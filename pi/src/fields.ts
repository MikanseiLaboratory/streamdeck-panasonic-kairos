export type Kind = "select" | "text" | "password" | "checkbox";

export type Field = {
  key: string;
  label: string;
  kind: Kind;
  options?: [string, string][];
  datasource?: string;
  placeholder?: string;
};

const MACRO_STATE: [string, string][] = [
  ["play", "Play"],
  ["stop", "Stop"],
  ["record", "Record"],
  ["stop_record", "Stop record"]
];

const BUS: [string, string][] = [
  ["sourceA", "sourceA"],
  ["sourceB", "sourceB"]
];

const AUDIO_TARGETS: [string, string][] = [
  ["master", "Master"],
  ...Array.from({ length: 16 }, (_, index): [string, string] => [
    `Channel ${index + 1}`,
    `Channel ${index + 1}`
  ])
];

const PLAYER_OP: [string, string][] = [
  ["begin", "Go to Begin"],
  ["rewind", "Rewind"],
  ["step_back", "Step back"],
  ["reverse", "Reverse play"],
  ["play", "Play"],
  ["pause", "Pause"],
  ["step_forward", "Step forward"],
  ["fast_forward", "Fast forward"],
  ["end", "Go to End"],
  ["0", "Repeat off"],
  ["1", "Repeat on"]
];

const scene: Field = { key: "scene_id", label: "Scene", kind: "select", datasource: "kairos_scenes" };
const layer: Field = { key: "layer_id", label: "Layer", kind: "select", datasource: "kairos_layers" };
const bus: Field = { key: "bus", label: "Bus", kind: "select", options: BUS };

export const FIELDS: Record<string, Field[]> = {
  macro: [
    { key: "macro_id", label: "Macro", kind: "select", datasource: "kairos_macros" },
    { key: "macro_state", label: "State", kind: "select", options: MACRO_STATE }
  ],
  "scene-macro": [
    scene,
    { key: "macro_id", label: "Macro", kind: "select", datasource: "kairos_scene_macros" },
    { key: "macro_state", label: "State", kind: "select", options: MACRO_STATE }
  ],
  snapshot: [
    scene,
    { key: "snapshot_id", label: "Snapshot", kind: "select", datasource: "kairos_snapshots" }
  ],
  action: [
    scene,
    { key: "action_id", label: "Action", kind: "select", datasource: "kairos_actions" }
  ],
  cut: [scene],
  auto: [scene],
  aux: [
    { key: "aux_id", label: "AUX", kind: "select", datasource: "kairos_aux" },
    { key: "source", label: "Source", kind: "select", datasource: "kairos_aux_sources" }
  ],
  layer: [
    scene,
    layer,
    bus,
    { key: "source", label: "Source", kind: "select", datasource: "kairos_layer_sources" }
  ],
  "force-source": [
    scene,
    layer,
    bus,
    { key: "source", label: "Source", kind: "select", datasource: "kairos_layer_sources" }
  ],
  "media-still": [
    scene,
    layer,
    bus,
    { key: "still_id", label: "Still", kind: "select", datasource: "kairos_stills" }
  ],
  "layer-cut": [scene, layer],
  "layer-auto": [scene, layer],
  player: [
    { key: "player_id", label: "Player", kind: "select", datasource: "kairos_players" },
    { key: "player_op", label: "Action", kind: "select", options: PLAYER_OP }
  ],
  "audio-mute": [
    { key: "audio_target", label: "Target", kind: "select", options: AUDIO_TARGETS },
    {
      key: "audio_mute",
      label: "Mute",
      kind: "select",
      options: [
        ["0", "Unmute"],
        ["1", "Mute"]
      ]
    }
  ],
  "input-tally": [{ key: "input_id", label: "Input", kind: "select", datasource: "kairos_inputs" }],
  multiviewer: [
    { key: "multiviewer_id", label: "Multiviewer", kind: "select", datasource: "kairos_multiviewers" },
    { key: "preset_id", label: "Preset", kind: "select", datasource: "kairos_presets" }
  ]
};

export const DEFAULTS = {
  connection_pick: "manual",
  host: "",
  port: "",
  tcp_port: "",
  password: "",
  https: false
};

export type Settings = typeof DEFAULTS & Record<string, unknown>;