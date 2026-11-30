"""Rimewright Lobby: a server list for console players (PlayStation, Xbox, Switch).

Console players cannot type a server address. Rimewright's Console Connect points a featured-server name at this server (DNS),
so they land here, pick a server from a menu and are transferred. Players on PC can use /servers too.
Config: plugins/rimewright_lobby/config.json (written by the Rimewright app, re-read on every join).
"""
import json

from endstone import Player
from endstone.event import PlayerJoinEvent, event_handler
from endstone.form import ActionForm, Button, ModalForm, TextInput
from endstone.plugin import Plugin

DEFAULTS = {"lobby": False, "title": "Server list", "message": "Pick a server to join.", "stay": "Stay on this server", "show_stay": True, "allow_custom": True, "servers": []}


class RimewrightLobby(Plugin):
    api_version = "0.11"

    commands = {
        "servers": {"description": "Open the server list", "usages": ["/servers"], "aliases": ["hub", "lobby"], "permissions": ["rimewright_lobby.command.servers"]},
    }
    permissions = {
        "rimewright_lobby.command.servers": {"description": "Use /servers", "default": True},
    }

    def on_enable(self) -> None:
        self.data_folder.mkdir(parents=True, exist_ok=True)
        self.register_events(self)
        self.logger.info("Rimewright Lobby ready. Config: " + str(self.data_folder / "config.json"))

    def cfg(self) -> dict:
        data = dict(DEFAULTS)
        try:
            data.update(json.loads((self.data_folder / "config.json").read_text(encoding="utf-8")))
        except Exception:
            pass
        return data

    @event_handler
    def on_join(self, event: PlayerJoinEvent) -> None:
        if not self.cfg().get("lobby"):
            return
        player = event.player
        # the client needs a moment before it can show a form
        self.server.scheduler.run_task(self, lambda: self.menu(player), delay=40)

    def on_command(self, sender, command, args) -> bool:
        if command.name == "servers":
            if isinstance(sender, Player):
                self.menu(sender)
            else:
                sender.send_message("Only players can open the server list.")
            return True
        return False

    def menu(self, player: Player) -> None:
        c = self.cfg()
        servers = [s for s in c.get("servers", []) if s.get("host")]
        buttons = []
        for s in servers:
            host, port = str(s["host"]), int(s.get("port", 19132) or 19132)
            buttons.append(Button(str(s.get("name") or host), on_click=lambda p, h=host, pt=port: self.go(p, h, pt)))
        if c.get("allow_custom"):
            buttons.append(Button("Enter an address...", on_click=lambda p: self.custom(p)))
        if c.get("show_stay"):
            buttons.append(Button(str(c.get("stay")), on_click=lambda p: None))
        player.send_form(ActionForm(title=str(c.get("title")), content=str(c.get("message")), buttons=buttons))

    def custom(self, player: Player) -> None:
        def submit(p: Player, raw: str) -> None:
            try:
                vals = json.loads(raw)
                host = str(vals[0]).strip()
                port = int(str(vals[1]).strip() or "19132")
            except Exception:
                p.send_message("That address does not look right.")
                return
            if not host or any(ch in host for ch in " /\\\"'") or not (1 <= port <= 65535):
                p.send_message("That address does not look right.")
                return
            self.go(p, host, port)

        player.send_form(ModalForm(title="Join a server", controls=[TextInput("Address", "play.example.com"), TextInput("Port", "19132", "19132")], submit_button="Join", on_submit=submit))

    def go(self, player: Player, host: str, port: int) -> None:
        self.logger.info(f"{player.name} -> {host}:{port}")
        player.send_message(f"Transferring to {host}:{port} ...")
        player.transfer(host, port)
