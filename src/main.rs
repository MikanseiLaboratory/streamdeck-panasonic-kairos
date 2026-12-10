use kairos_plugin::state::AppState;
use streamdeck_plugin::Plugin;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    kairos_plugin::force_link();
    Plugin::builder(std::env::args().skip(1))
        .state(AppState::default())
        .add_registered_actions()
        .run()
        .await?;
    Ok(())
}
