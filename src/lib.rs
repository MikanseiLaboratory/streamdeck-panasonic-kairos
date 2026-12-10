//! Panasonic KAIROS Stream Deck plugin.

pub mod actions;
pub mod lists;
pub mod pool;
pub mod settings;
pub mod state;
pub mod tally;

/// Ensure the action registrations are linked into the binary.
pub fn force_link() {
    actions::force_link();
}
