local obs = obslua
local ffi = require("ffi")

ffi.cdef[[
typedef struct {
    uint32_t cb;
    wchar_t *reserved, *desktop, *title;
    uint32_t x, y, width, height, xChars, yChars, fill, flags;
    uint16_t show, reservedSize;
    void *reservedBytes, *stdinHandle, *stdoutHandle, *stderrHandle;
} MusicStartupInfo;
typedef struct {
    void *process, *thread;
    uint32_t pid, threadId;
} MusicProcessInfo;
int __stdcall MultiByteToWideChar(unsigned int, uint32_t, const char *, int, wchar_t *, int);
int __stdcall CreateProcessW(const wchar_t *, wchar_t *, void *, void *, int, uint32_t,
    void *, const wchar_t *, MusicStartupInfo *, MusicProcessInfo *);
uint32_t __stdcall WaitForSingleObject(void *, uint32_t);
int __stdcall TerminateProcess(void *, unsigned int);
int __stdcall CloseHandle(void *);
uint32_t __stdcall GetLastError(void);
uint32_t __stdcall GetCurrentProcessId(void);
int __stdcall CompareStringOrdinal(const wchar_t *, int, const wchar_t *, int, int);
]]

local win = ffi.load("kernel32")
local collector
local retry_after = 0

local function wide(value)
    local size = win.MultiByteToWideChar(65001, 0, value, -1, nil, 0)
    if size == 0 then return nil end
    local buffer = ffi.new("wchar_t[?]", size)
    if win.MultiByteToWideChar(65001, 0, value, -1, buffer, size) == 0 then return nil end
    return buffer
end

local function stop_collector()
    if collector then
        win.TerminateProcess(collector, 0)
        win.CloseHandle(collector)
        collector = nil
    end
end

local function has_widget(expected_path)
    local sources = obs.obs_enum_sources()
    if not sources then return false end
    local found = false
    for _, source in ipairs(sources) do
        if obs.obs_source_get_id(source) == "browser_source" then
            local settings = obs.obs_source_get_settings(source)
            local path = obs.obs_data_get_string(settings, "local_file")
            local local_file = obs.obs_data_get_bool(settings, "is_local_file")
            obs.obs_data_release(settings)
            local path_wide = local_file and wide(path:gsub("/", "\\")) or nil
            if path_wide and win.CompareStringOrdinal(path_wide, -1, expected_path, -1, 1) == 2 then
                found = true
                break
            end
        end
    end
    obs.source_list_release(sources)
    return found
end

local function check_widget()
    local tracker_dir = script_path():gsub("/", "\\"):gsub("\\+$", "")
    local project = tracker_dir:match("^(.*\\)[^\\]+$")
    if not project then return end
    if not has_widget(wide(project .. "now-playing.html")) then
        stop_collector()
        retry_after = 0
        return
    end
    if collector then
        if win.WaitForSingleObject(collector, 0) == 258 then return end
        win.CloseHandle(collector)
        collector = nil
    end
    if os.time() < retry_after then return end
    retry_after = os.time() + 5

    local powershell = (os.getenv("SystemRoot") or "C:\\Windows") ..
        "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
    local command = ('"%s" -NoProfile -NonInteractive -File "%s\\now-playing.ps1" -ObsProcessId %d')
        :format(powershell, tracker_dir, tonumber(win.GetCurrentProcessId()))
    local startup = ffi.new("MusicStartupInfo[1]")
    local process = ffi.new("MusicProcessInfo[1]")
    startup[0].cb = ffi.sizeof("MusicStartupInfo")
    if win.CreateProcessW(wide(powershell), wide(command), nil, nil, 0, 0x08000000,
        nil, nil, startup, process) == 0 then
        obs.script_log(obs.LOG_WARNING, "Music tracker launch failed. Windows error " .. tonumber(win.GetLastError()))
        return
    end
    win.CloseHandle(process[0].thread)
    collector = process[0].process
end

function script_description()
    return "Starts the Windows music tracker when now-playing.html is used as a local Browser Source."
end

function script_load()
    obs.timer_add(check_widget, 1000)
end

function script_unload()
    obs.timer_remove(check_widget)
    stop_collector()
end
