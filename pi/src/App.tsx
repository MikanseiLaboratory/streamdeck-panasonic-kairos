import { useEffect, useMemo, useState } from "react";
import {
  usePluginMessage,
  useSendToPlugin,
  useSettings,
  useStreamDeck
} from "@mikanseilaboratory/streamdeck-pi-client";
import { DEFAULTS, FIELDS, type Field, type Settings } from "./fields";

const PREFIX = "dev.mikanseilaboratory.kairos.";

type Item = { label: string; value: string };

type Payload = {
  event?: string;
  items?: Item[];
  connected?: boolean;
  status?: string;
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row">
      <label>{label}</label>
      <div className="control">{children}</div>
    </div>
  );
}

function Control({
  field,
  value,
  options,
  onChange
}: {
  field: Field;
  value: string;
  options: [string, string][];
  onChange: (next: string) => void;
}) {
  if (field.kind === "checkbox") {
    return (
      <input type="checkbox" checked={value === "true"} onChange={(event) => onChange(String(event.target.checked))} />
    );
  }
  if (field.kind === "select") {
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">--</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      type={field.kind === "password" ? "password" : "text"}
      value={value}
      placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function App() {
  const deck = useStreamDeck();
  const action = useSettings<Settings>(DEFAULTS as never);
  const send = useSendToPlugin();
  const [lists, setLists] = useState<Record<string, Item[]>>({});
  const [status, setStatus] = useState("Not connected");
  const [connected, setConnected] = useState(false);

  const kind = (deck.actionInfo?.action ?? "").replace(PREFIX, "");
  const settings = action.settings as Record<string, unknown>;
  const text = (key: string) => {
    const value = settings[key];
    return typeof value === "string" ? value : value == null ? "" : String(value);
  };

  const write = (patch: Record<string, unknown>) => action.setSettings((previous) => ({ ...previous, ...patch }) as never);

  const fields = useMemo(() => FIELDS[kind] ?? [], [kind]);

  useEffect(() => {
    send({ event: "kairos_state" });
    for (const field of fields) {
      if (field.datasource) send({ event: field.datasource });
    }
    send({ event: "kairos_connections" });
  }, [fields, send]);

  usePluginMessage((payload: Payload) => {
    if (payload.event === "kairos_state") {
      setConnected(Boolean(payload.connected));
      setStatus(payload.status ?? (payload.connected ? "Connected to KAIROS" : "Not connected"));
      return;
    }
    if (payload.event && payload.items) {
      setLists((previous) => ({ ...previous, [payload.event as string]: payload.items as Item[] }));
    }
  });

  const pick = text("connection_pick") || "manual";
  const manual = pick === "manual" || pick === "";

  const optionsFor = (field: Field): [string, string][] => {
    if (field.options) return field.options;
    if (!field.datasource) return [];
    return (lists[field.datasource] ?? []).map((item): [string, string] => [item.value, item.label]);
  };

  const connectionOptions: [string, string][] = [
    ["manual", "Enter IP"],
    ...(lists.kairos_connections ?? []).map((item): [string, string] => [item.value, item.label])
  ];

  return (
    <div>
      <h1>Panasonic KAIROS</h1>

      <Row label="Connection">
        <select
          value={connectionOptions.some(([value]) => value === pick) ? pick : "manual"}
          onChange={(event) => {
            const next = event.target.value;
            if (next === "manual") {
              write({ connection_pick: "manual" });
              return;
            }
            const [host, port, password, https, tcpPort] = next.split("\t");
            write({
              connection_pick: next,
              host: host ?? "",
              port: port ?? "",
              password: password ?? "",
              https: https === "1",
              tcp_port: tcpPort ?? ""
            });
          }}
        >
          {connectionOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Row>

      <Row label="Status">
        <span className="status" style={{ color: connected ? "#8ee08e" : "#e59a9a" }}>
          {status}
        </span>
      </Row>

      {manual && (
        <>
          <Row label="Host">
            <input value={text("host")} placeholder="192.168.10.10" onChange={(event) => write({ host: event.target.value })} />
          </Row>
          <Row label="Port">
            <input value={text("port")} placeholder="1234" onChange={(event) => write({ port: event.target.value })} />
          </Row>
          <Row label="TCP Port">
            <input value={text("tcp_port")} placeholder="3005" onChange={(event) => write({ tcp_port: event.target.value })} />
          </Row>
          <Row label="Password">
            <input
              type="password"
              value={text("password")}
              onChange={(event) => write({ password: event.target.value })}
            />
          </Row>
          <Row label="HTTPS">
            <input
              type="checkbox"
              checked={settings.https === true}
              onChange={(event) => write({ https: event.target.checked })}
            />
          </Row>
        </>
      )}

      {fields.map((field) => (
        <Row key={field.key} label={field.label}>
          <Control
            field={field}
            value={text(field.key)}
            options={optionsFor(field)}
            onChange={(next) => write({ [field.key]: next })}
          />
        </Row>
      ))}

      <p className="hint">Settings save as you change them.</p>
    </div>
  );
}