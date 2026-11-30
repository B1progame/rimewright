// {{NAME}} - an Endstone plugin scaffolded by Rimewright.
// Build with build.ps1 (or the mod_build MCP tool). Docs: https://endstone.dev
#include <endstone/command/command.h>
#include <endstone/command/command_sender.h>
#include <endstone/event/server/server_load_event.h>
#include <endstone/plugin/plugin.h>
#include <endstone/scheduler/scheduler.h>

#include "studio.h"

class {{CLASS}} : public endstone::Plugin {
public:
    void onEnable() override {
        getLogger().info("{{NAME}} enabled");
        studio::postEvent("{\"type\":\"enabled\",\"mod\":\"{{ID}}\"}");
        // Example: once per second send the number of online players to the live page.
        getServer().getScheduler().runTaskTimer(*this, [this] {
            const auto players = getServer().getOnlinePlayers().size();
            studio::postEvent("{\"type\":\"players\",\"count\":" + std::to_string(players) + "}");
        }, 20, 20);
    }

    void onDisable() override { getLogger().info("{{NAME}} disabled"); }

    bool onCommand(endstone::CommandSender &sender, const endstone::Command &command, const std::vector<std::string> &args) override {
        if (command.getName() == "{{ID_CMD}}") {
            sender.sendMessage("{{NAME}} is running.");
            return true;
        }
        return false;
    }
};

ENDSTONE_PLUGIN("{{ID_PLUGIN}}", "0.1.0", {{CLASS}}) {
    description = "{{DESCRIPTION}}";
    command("{{ID_CMD}}").description("Show {{NAME}} status").usages("/{{ID_CMD}}").permissions("{{ID_PLUGIN}}.use");
    permission("{{ID_PLUGIN}}.use").description("Use {{NAME}}").default_(endstone::PermissionDefault::True);
}
