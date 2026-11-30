"""Rimewright Lobby: a server list for console players (PlayStation, Xbox, Switch).

Console players cannot type a server address. Rimewright's Console Connect sends them here (DNS redirect or the Friends tab),
they pick a server from a menu and are transferred. Like BedrockConnect, every player also has a personal list of saved servers.
Config: plugins/rimewright_lobby/config.json (written by the Rimewright app, re-read on every join).
Personal lists: plugins/rimewright_lobby/players/<player id>.json
"""
import json

from endstone import Player
from endstone.event import PlayerJoinEvent, event_handler
from endstone.form import ActionForm, Button, Dropdown, ModalForm, TextInput
from endstone.plugin import Plugin

DEFAULTS = {"lobby": False, "title": "Server list", "message": "Pick a server to join.", "stay": "Stay on this server", "show_stay": True, "allow_custom": True, "servers": []}
MAX_SAVED = 20


def valid_host(host: str) -> bool:
    return bool(host) and len(host) < 200 and not any(ch in host for ch in " /\\\"'<>|&;") and "." in host or host == "localhost"


class RimewrightLobby(Plugin):
    api_version = "0.11"

    commands = {
        "servers": {"description": "Open the server list", "usages": ["/servers"], "aliases": ["hub", "lobby"], "permissions": ["rimewright_lobby.command.servers"]},
    }
    permissions = {
        "rimewright_lobby.command.servers": {"description": "Use /servers", "default": True},
    }

    def on_enable(self) -> None:
        (self.data_folder / "players").mkdir(parents=True, exist_ok=True)
        self.register_events(self)
        self.logger.info("Rimewright Lobby ready. Config: " + str(self.data_folder / "config.json"))

    # ---- storage
    def cfg(self) -> dict:
        data = dict(DEFAULTS)
        try:
            data.update(json.loads((self.data_folder / "config.json").read_text(encoding="utf-8")))
        except Exception:
            pass
        return data

    def _pfile(self, player: Player):
        return self.data_folder / "players" / (str(player.unique_id) + ".json")

    def saved(self, player: Player) -> list:
        try:
            data = json.loads(self._pfile(player).read_text(encoding="utf-8"))
            return [s for s in data if isinstance(s, dict) and s.get("host")]
        except Exception:
            return []

    def store(self, player: Player, servers: list) -> None:
        try:
            self._pfile(player).write_text(json.dumps(servers[:MAX_SAVED], indent=2), encoding="utf-8")
        except Exception as e:
            self.logger.warning(f"could not save list: {e}")

    # ---- events and commands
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

    # ---- menus
    def menu(self, player: Player) -> None:
        c = self.cfg()
        buttons = []
        for s in [s for s in c.get("servers", []) if s.get("host")]:
            buttons.append(self._server_button(str(s.get("name") or s["host"]), s))
        mine = self.saved(player)
        for s in mine:
            buttons.append(self._server_button("* " + str(s.get("name") or s["host"]), s))
        buttons.append(Button("Add a server to my list", on_click=lambda p: self.add_form(p)))
        if mine:
            buttons.append(Button("Remove a server from my list", on_click=lambda p: self.remove_form(p)))
        if c.get("allow_custom"):
            buttons.append(Button("Join an address once", on_click=lambda p: self.once_form(p)))
        if c.get("show_stay"):
            buttons.append(Button(str(c.get("stay")), on_click=lambda p: None))
        player.send_form(ActionForm(title=str(c.get("title")), content=str(c.get("message")), buttons=buttons))

    def _server_button(self, label: str, s: dict) -> Button:
        host, port = str(s["host"]), int(s.get("port", 19132) or 19132)
        return Button(label, on_click=lambda p, h=host, pt=port: self.go(p, h, pt))

    def _parse(self, raw: str, fields: int):
        vals = json.loads(raw)
        return [str(v).strip() for v in vals[:fields]]

    def once_form(self, player: Player) -> None:
        def submit(p: Player, raw: str) -> None:
            try:
                host, port = self._parse(raw, 2)
                port = int(port or "19132")
            except Exception:
                return p.send_message("That address does not look right.")
            if not valid_host(host) or not (1 <= port <= 65535):
                return p.send_message("That address does not look right.")
            self.go(p, host, port)

        player.send_form(ModalForm(title="Join a server", controls=[TextInput("Address", "play.example.com"), TextInput("Port", "19132", "19132")], submit_button="Join", on_submit=submit))

    def add_form(self, player: Player) -> None:
        def submit(p: Player, raw: str) -> None:
            try:
                name, host, port = self._parse(raw, 3)
                port = int(port or "19132")
            except Exception:
                return p.send_message("That does not look right.")
            if not valid_host(host) or not (1 <= port <= 65535):
                return p.send_message("That address does not look right.")
            lst = self.saved(p)
            if len(lst) >= MAX_SAVED:
                return p.send_message(f"Your list is full ({MAX_SAVED} servers). Remove one first.")
            lst.append({"name": (name or host)[:40], "host": host, "port": port})
            self.store(p, lst)
            p.send_message("Saved. Open /servers to join it.")
            self.menu(p)

        player.send_form(ModalForm(title="Add a server", controls=[TextInput("Name", "My server"), TextInput("Address", "play.example.com"), TextInput("Port", "19132", "19132")], submit_button="Save", on_submit=submit))

    def remove_form(self, player: Player) -> None:
        lst = self.saved(player)
        if not lst:
            return player.send_message("Your list is empty.")

        def submit(p: Player, raw: str) -> None:
            try:
                idx = int(json.loads(raw)[0])
            except Exception:
                return
            cur = self.saved(p)
            if 0 <= idx < len(cur):
                gone = cur.pop(idx)
                self.store(p, cur)
                p.send_message(f"Removed {gone.get('name') or gone.get('host')}.")

        player.send_form(ModalForm(title="Remove a server", controls=[Dropdown("Server", [str(s.get("name") or s["host"]) for s in lst])], submit_button="Remove", on_submit=submit))

    def go(self, player: Player, host: str, port: int) -> None:
        self.logger.info(f"{player.name} -> {host}:{port}")
        player.send_message(f"Transferring to {host}:{port} ...")
        player.transfer(host, port)
