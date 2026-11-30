// Tiny client for the Rimewright mod API (127.0.0.1 only). The app passes the address and a per-session token to the server process via
// the environment variables BOREAL_STUDIO_API and BOREAL_STUDIO_TOKEN. Calls fail silently when the app is not running.
#pragma once
#include <windows.h>
#include <winhttp.h>
#include <string>
#pragma comment(lib, "winhttp.lib")

namespace studio {
inline bool post(const std::string &path, const std::string &body, const wchar_t *contentType) {
    char api[256]{}, token[128]{};
    if (!GetEnvironmentVariableA("BOREAL_STUDIO_API", api, sizeof api) || !GetEnvironmentVariableA("BOREAL_STUDIO_TOKEN", token, sizeof token)) return false;
    std::string url = api;  // http://127.0.0.1:PORT
    const auto colon = url.rfind(':');
    if (colon == std::string::npos) return false;
    const INTERNET_PORT port = static_cast<INTERNET_PORT>(std::stoi(url.substr(colon + 1)));
    HINTERNET s = WinHttpOpen(L"BorealMod/1", WINHTTP_ACCESS_TYPE_NO_PROXY, nullptr, nullptr, 0);
    if (!s) return false;
    HINTERNET c = WinHttpConnect(s, L"127.0.0.1", port, 0);
    std::wstring wpath(path.begin(), path.end());
    HINTERNET r = c ? WinHttpOpenRequest(c, L"POST", wpath.c_str(), nullptr, nullptr, nullptr, 0) : nullptr;
    bool ok = false;
    if (r) {
        std::wstring hdr = L"X-Boreal-Token: " + std::wstring(token, token + strlen(token)) + L"\r\nContent-Type: " + contentType + L"\r\n";
        ok = WinHttpSendRequest(r, hdr.c_str(), static_cast<DWORD>(-1), const_cast<char *>(body.data()), static_cast<DWORD>(body.size()), static_cast<DWORD>(body.size()), 0) && WinHttpReceiveResponse(r, nullptr);
    }
    if (r) WinHttpCloseHandle(r);
    if (c) WinHttpCloseHandle(c);
    WinHttpCloseHandle(s);
    return ok;
}
// Send a JSON event to your live page (read it there with Rimewright.on(...)).
inline bool postEvent(const std::string &json) { return post("/api/v1/mods/{{ID}}/event", json, L"application/json"); }
// Send an image (PNG or JPEG bytes) shown live on your page: <img src=Rimewright.frameUrl()>.
inline bool postFrame(const std::string &bytes, bool png = true) { return post("/api/v1/mods/{{ID}}/frame", bytes, png ? L"image/png" : L"image/jpeg"); }
}  // namespace studio
