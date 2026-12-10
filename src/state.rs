//! Plugin state: the KAIROS pool, the keys on the deck, and the open inspectors.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use streamdeck_plugin::{async_trait, CommandSender, PluginService, Target};
use tokio::sync::mpsc;
use tokio::sync::oneshot;

use crate::actions::{self, build_job, skip_ok};
use crate::pool::{ConnectionStatus, EndpointKey, Pool, Work};
use crate::settings::{ActionSettings, EndpointInfo, ListItem, PiMessage, PiOut};
use crate::tally::{image_data_uri, TallyBinding, TallyLight};

#[derive(Clone)]
struct KeyWatch {
    endpoint: Option<EndpointKey>,
    binding: TallyBinding,
}

struct Inner {
    pool: Mutex<Pool>,
    open_pi: Mutex<HashMap<String, String>>,
    watches: Mutex<HashMap<String, KeyWatch>>,
    last_light: Mutex<HashMap<String, Option<TallyLight>>>,
    sender: Mutex<Option<CommandSender>>,
    status_rx: Mutex<Option<mpsc::UnboundedReceiver<(EndpointKey, ConnectionStatus)>>>,
    idle_rx: Mutex<Option<mpsc::UnboundedReceiver<(EndpointKey, u64)>>>,
}

/// Shared plugin state handed to every action.
#[derive(Clone)]
pub struct AppState {
    inner: Arc<Inner>,
}

impl Default for AppState {
    fn default() -> Self {
        let (status_tx, status_rx) = mpsc::unbounded_channel();
        let (idle_tx, idle_rx) = mpsc::unbounded_channel();
        Self {
            inner: Arc::new(Inner {
                pool: Mutex::new(Pool::new(status_tx, idle_tx)),
                open_pi: Mutex::new(HashMap::new()),
                watches: Mutex::new(HashMap::new()),
                last_light: Mutex::new(HashMap::new()),
                sender: Mutex::new(None),
                status_rx: Mutex::new(Some(status_rx)),
                idle_rx: Mutex::new(Some(idle_rx)),
            }),
        }
    }
}

#[async_trait]
impl PluginService for AppState {
    async fn start(&self, sender: CommandSender) -> streamdeck_plugin::Result<()> {
        *self.inner.sender.lock().unwrap() = Some(sender);
        let state = self.clone();
        tokio::spawn(async move { state.pump().await });
        Ok(())
    }
}

impl AppState {
    fn out(&self) -> Option<CommandSender> {
        self.inner.sender.lock().unwrap().clone()
    }

    fn log(&self, message: &str) {
        if let Some(sender) = self.out() {
            let _ = sender.log_message(message);
        }
    }

    /// Drains pool status/idle events and refreshes tally once a second.
    async fn pump(&self) {
        let status_rx = self.inner.status_rx.lock().unwrap().take();
        let idle_rx = self.inner.idle_rx.lock().unwrap().take();
        let (Some(mut status_rx), Some(mut idle_rx)) = (status_rx, idle_rx) else {
            return;
        };
        let mut tick = tokio::time::interval(Duration::from_secs(1));
        loop {
            tokio::select! {
                status = status_rx.recv() => {
                    let Some((key, status)) = status else { break };
                    self.on_status(key, status);
                }
                idle = idle_rx.recv() => {
                    let Some((key, generation)) = idle else { break };
                    self.inner.pool.lock().unwrap().apply_idle(key, generation);
                }
                _ = tick.tick() => self.poll_tally(),
            }
        }
    }

    pub fn watch_key(&self, action: &str, context: &str, settings: &ActionSettings) {
        let endpoint = EndpointKey::from_settings(settings);
        {
            let mut pool = self.inner.pool.lock().unwrap();
            pool.pin(context, endpoint.clone());
        }
        self.inner.watches.lock().unwrap().insert(
            context.to_string(),
            KeyWatch {
                endpoint,
                binding: TallyBinding {
                    action: action.to_string(),
                    settings: settings.clone(),
                },
            },
        );
        self.refresh_tally_image(context, None);
        self.refresh_open_lists(action, context);
        self.broadcast_status();
    }

    pub fn unwatch_key(&self, context: &str) {
        self.inner.watches.lock().unwrap().remove(context);
        self.inner.last_light.lock().unwrap().remove(context);
        self.set_image(context, None);
        self.inner.pool.lock().unwrap().unpin(context);
    }

    pub fn pi_opened(&self, action: &str, context: &str) {
        self.inner
            .open_pi
            .lock()
            .unwrap()
            .insert(context.to_string(), action.to_string());
        let known = self
            .inner
            .pool
            .lock()
            .unwrap()
            .status_for_context(context)
            .is_some();
        if !known {
            if let Some(sender) = self.out() {
                let _ = sender.get_settings(context, None);
            }
        }
        self.push_status(context);
        self.refresh_open_lists(action, context);
    }

    pub fn pi_closed(&self, context: &str) {
        self.inner.open_pi.lock().unwrap().remove(context);
    }

    pub fn run_action(&self, action: &str, context: &str, settings: &ActionSettings) {
        if action == actions::INPUT_TALLY {
            return;
        }
        let job = match build_job(action, settings) {
            Ok(job) => job,
            Err(e) => {
                self.log(&e);
                self.alert(context);
                return;
            }
        };
        let Some(key) = EndpointKey::from_settings(settings) else {
            self.alert(context);
            return;
        };
        let tx = self.inner.pool.lock().unwrap().sender(&key);
        let outgoing = self.clone();
        let context = context.to_string();
        let skip = skip_ok(action);
        tokio::spawn(async move {
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx
                .send(Work::Exec {
                    job,
                    reply: reply_tx,
                })
                .is_err()
            {
                outgoing.alert(&context);
                return;
            }
            match reply_rx.await {
                Ok(Ok(())) => {
                    if !skip {
                        outgoing.ok(&context);
                    }
                }
                Ok(Err(e)) => {
                    outgoing.log(&e);
                    outgoing.alert(&context);
                }
                Err(_) => outgoing.alert(&context),
            }
        });
    }

    pub fn on_pi_message(&self, action: &str, context: &str, payload: PiMessage) {
        let Some(event) = payload.event.filter(|e| e.starts_with("kairos_")) else {
            return;
        };
        if event == "kairos_state" {
            self.push_status(context);
            return;
        }
        if event == "kairos_connections" {
            self.push_connections(action, context);
            return;
        }
        let watch = self.inner.watches.lock().unwrap().get(context).cloned();
        let Some(watch) = watch else {
            self.to_pi(action, context, &PiOut::items(event, Vec::new()));
            return;
        };
        let Some(key) = watch.endpoint.clone() else {
            self.to_pi(action, context, &PiOut::items(event.clone(), Vec::new()));
            self.push_status(context);
            return;
        };
        let settings = watch.binding.settings.clone();
        let tx = self.inner.pool.lock().unwrap().sender(&key);
        let outgoing = self.clone();
        let action = action.to_string();
        let context = context.to_string();
        tokio::spawn(async move {
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx
                .send(Work::Lists {
                    event: event.clone(),
                    settings: Box::new(settings),
                    reply: reply_tx,
                })
                .is_err()
            {
                outgoing.to_pi(&action, &context, &PiOut::items(event, Vec::new()));
                return;
            }
            let items = match reply_rx.await {
                Ok(Ok(items)) => items,
                _ => Vec::new(),
            };
            outgoing.to_pi(&action, &context, &PiOut::items(event, items));
        });
    }

    fn datasource_events(action: &str) -> &'static [&'static str] {
        match action {
            actions::MACRO => &["kairos_macros"],
            actions::SCENE_MACRO => &["kairos_scenes", "kairos_scene_macros"],
            actions::SNAPSHOT => &["kairos_scenes", "kairos_snapshots"],
            actions::ACTION => &["kairos_scenes", "kairos_actions"],
            actions::CUT | actions::AUTO => &["kairos_scenes"],
            actions::AUX => &["kairos_aux", "kairos_aux_sources"],
            actions::LAYER | actions::FORCE_SOURCE => {
                &["kairos_scenes", "kairos_layers", "kairos_layer_sources"]
            }
            actions::MEDIA_STILL => &["kairos_scenes", "kairos_layers", "kairos_stills"],
            actions::LAYER_CUT | actions::LAYER_AUTO => &["kairos_scenes", "kairos_layers"],
            actions::PLAYER => &["kairos_players"],
            actions::INPUT_TALLY => &["kairos_inputs"],
            actions::MULTIVIEWER => &["kairos_multiviewers", "kairos_presets"],
            _ => &[],
        }
    }

    fn refresh_open_lists(&self, action: &str, context: &str) {
        if !self.inner.open_pi.lock().unwrap().contains_key(context) {
            return;
        }
        self.push_connections(action, context);
        for event in Self::datasource_events(action) {
            self.on_pi_message(
                action,
                context,
                PiMessage {
                    event: Some((*event).to_string()),
                },
            );
        }
    }

    fn connection_items(&self) -> Vec<ListItem> {
        let list = self.inner.pool.lock().unwrap().endpoint_list();
        let mut host_counts: HashMap<String, usize> = HashMap::new();
        for (key, _) in &list {
            *host_counts
                .entry(format!("{}:{}", key.host, key.port))
                .or_default() += 1;
        }
        let mut items = vec![ListItem {
            label: "Enter host".into(),
            value: "manual".into(),
        }];
        for (key, status) in list {
            let mut addr = if key.port.is_empty() {
                key.host.clone()
            } else {
                format!("{}:{}", key.host, key.port)
            };
            if key.https {
                addr.push_str(" (https)");
            }
            let count_key = format!("{}:{}", key.host, key.port);
            let label = if host_counts.get(&count_key).copied().unwrap_or(0) > 1 {
                format!("{} ({}) · {status}", addr, key.password)
            } else {
                format!("{addr} · {status}")
            };
            let https = if key.https { "1" } else { "0" };
            items.push(ListItem {
                label,
                value: format!(
                    "{}\t{}\t{}\t{https}\t{}",
                    key.host, key.port, key.password, key.tcp_port
                ),
            });
        }
        items
    }

    fn push_connections(&self, action: &str, context: &str) {
        let items = self.connection_items();
        self.to_pi(action, context, &PiOut::items("kairos_connections", items));
    }

    fn on_status(&self, key: EndpointKey, status: ConnectionStatus) {
        let connected = status.is_connected();
        let contexts = {
            let mut pool = self.inner.pool.lock().unwrap();
            pool.set_status(key.clone(), status);
            pool.contexts_for(&key)
        };
        if !connected {
            for context in contexts {
                self.refresh_tally_image(&context, Some(None));
            }
        }
        self.broadcast_status();
    }

    fn broadcast_status(&self) {
        let contexts: Vec<String> = self.inner.open_pi.lock().unwrap().keys().cloned().collect();
        for context in contexts {
            self.push_status(&context);
        }
    }

    fn push_status(&self, context: &str) {
        let action = self.inner.open_pi.lock().unwrap().get(context).cloned();
        let Some(action) = action else {
            return;
        };
        let (connected, label, endpoints) = {
            let pool = self.inner.pool.lock().unwrap();
            let connected = pool
                .status_for_context(context)
                .is_some_and(ConnectionStatus::is_connected);
            let label = pool
                .status_for_context(context)
                .map(ConnectionStatus::label)
                .unwrap_or_else(|| "Not connected".to_string());
            let endpoints = pool
                .endpoint_list()
                .into_iter()
                .map(|(key, status)| EndpointInfo {
                    host: key.host,
                    port: key.port,
                    password: key.password,
                    https: key.https,
                    status,
                })
                .collect();
            (connected, label, endpoints)
        };
        self.to_pi(&action, context, &PiOut::state(connected, label, endpoints));
        self.push_connections(&action, context);
    }

    fn poll_tally(&self) {
        let watches: Vec<(String, TallyBinding)> = {
            let watches = self.inner.watches.lock().unwrap();
            watches
                .iter()
                .filter(|(_, w)| w.binding.watches())
                .map(|(c, w)| (c.clone(), w.binding.clone()))
                .collect()
        };
        if watches.is_empty() {
            return;
        }
        let mut keys: Vec<EndpointKey> = Vec::new();
        for (context, _) in &watches {
            let endpoint = self
                .inner
                .watches
                .lock()
                .unwrap()
                .get(context)
                .and_then(|w| w.endpoint.clone());
            if let Some(key) = endpoint {
                if !keys.contains(&key) {
                    keys.push(key);
                }
            }
        }
        for key in keys {
            let tx = self.inner.pool.lock().unwrap().sender(&key);
            let outgoing = self.clone();
            let watches: Vec<(String, TallyBinding)> = watches
                .iter()
                .filter(|(c, _)| {
                    self.inner
                        .watches
                        .lock()
                        .unwrap()
                        .get(c)
                        .is_some_and(|w| w.endpoint.as_ref() == Some(&key))
                })
                .cloned()
                .collect();
            let outgoing = outgoing.clone();
            tokio::spawn(async move {
                let (reply_tx, reply_rx) = oneshot::channel();
                if tx.send(Work::Tally { reply: reply_tx }).is_err() {
                    return;
                }
                let Ok(Ok(snap)) = reply_rx.await else {
                    return;
                };
                for (context, binding) in watches {
                    let light =
                        crate::tally::light_for(&binding, &snap.scenes, &snap.auxes, &snap.inputs);
                    outgoing.set_image(&context, light.map(image_data_uri));
                }
            });
        }
    }

    fn refresh_tally_image(&self, context: &str, forced: Option<Option<TallyLight>>) {
        let light = forced.unwrap_or(None);
        {
            let last = self.inner.last_light.lock().unwrap();
            if last.get(context) == Some(&light) {
                return;
            }
        }
        self.inner
            .last_light
            .lock()
            .unwrap()
            .insert(context.to_string(), light);
        self.set_image(context, light.map(image_data_uri));
    }

    fn set_image(&self, context: &str, image: Option<String>) {
        if let Some(sender) = self.out() {
            let _ = sender.set_image(context, image.as_deref(), Target::HardwareAndSoftware, None);
        }
    }

    fn ok(&self, context: &str) {
        if let Some(sender) = self.out() {
            let _ = sender.show_ok(context);
        }
    }

    fn alert(&self, context: &str) {
        if let Some(sender) = self.out() {
            let _ = sender.show_alert(context);
        }
    }

    fn to_pi(&self, action: &str, context: &str, payload: &PiOut) {
        let _ = action;
        if let Some(sender) = self.out() {
            if let Ok(value) = serde_json::to_value(payload) {
                let _ = sender.send_to_property_inspector(context, &value);
            }
        }
    }
}
