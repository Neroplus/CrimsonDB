#define _CRT_SECURE_NO_WARNINGS
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "user32.lib")

#define PORT 8090

static int is_port_open(int port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return 0;
    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((u_short)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    int ok = (connect(s, (struct sockaddr*)&addr, sizeof(addr)) == 0);
    closesocket(s);
    return ok;
}

static int file_exists(const wchar_t* path) {
    DWORD attr = GetFileAttributesW(path);
    return (attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY));
}

static int dir_is_writable(const wchar_t* dir) {
    wchar_t probe[MAX_PATH];
    swprintf(probe, MAX_PATH, L"%ls\\._blood_write_test.tmp", dir);
    HANDLE h = CreateFileW(probe, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_HIDDEN | FILE_FLAG_DELETE_ON_CLOSE, NULL);
    if (h == INVALID_HANDLE_VALUE) return 0;
    CloseHandle(h);
    return 1;
}

static void sync_asset(const wchar_t* srcDir, const wchar_t* dstDir, const wchar_t* name) {
    wchar_t s[MAX_PATH], d[MAX_PATH];
    swprintf(s, MAX_PATH, L"%ls\\%ls", srcDir, name);
    swprintf(d, MAX_PATH, L"%ls\\%ls", dstDir, name);
    if (file_exists(s)) {
        CopyFileW(s, d, FALSE);
    }
}

static int find_edge(wchar_t* outPath, size_t cap) {
    const wchar_t* candidates[] = {
        L"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        L"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
    };
    for (int i = 0; i < 4; i++) {
        if (file_exists(candidates[i])) {
            wcsncpy(outPath, candidates[i], cap - 1);
            outPath[cap - 1] = L'\0';
            return 1;
        }
    }
    return 0;
}

static BOOL CALLBACK enum_blood_win_cb(HWND hwnd, LPARAM lParam) {
    if (!IsWindowVisible(hwnd)) return TRUE;
    wchar_t title[256];
    int len = GetWindowTextW(hwnd, title, 255);
    if (len <= 0) return TRUE;
    title[len] = L'\0';
    if (wcsstr(title, L"CrimsonDB") != NULL || wcsstr(title, L"127.0.0.1") != NULL) {
        *(int*)lParam = 1;
        return FALSE;
    }
    return TRUE;
}

static int is_blood_window_open(void) {
    int found = 0;
    EnumWindows(enum_blood_win_cb, (LPARAM)&found);
    return found;
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, PWSTR lpCmdLine, int nCmdShow) {
    (void)hInst; (void)hPrev; (void)lpCmdLine; (void)nCmdShow;

    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);

    wchar_t exeFull[MAX_PATH];
    GetModuleFileNameW(NULL, exeFull, MAX_PATH);
    wchar_t appDir[MAX_PATH];
    wcsncpy(appDir, exeFull, MAX_PATH - 1);
    appDir[MAX_PATH - 1] = L'\0';
    wchar_t* lastSlash = wcsrchr(appDir, L'\\');
    if (lastSlash) *lastSlash = L'\0';

    // Determinar carpeta de trabajo escribible (portátil junto al .exe o Documentos\Blood DB Studio)
    wchar_t runDir[MAX_PATH];
    if (dir_is_writable(appDir)) {
        wcsncpy(runDir, appDir, MAX_PATH - 1);
        runDir[MAX_PATH - 1] = L'\0';
    } else {
        wchar_t docs[MAX_PATH];
        if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_PERSONAL, NULL, 0, docs))) {
            swprintf(runDir, MAX_PATH, L"%ls\\CrimsonDB", docs);
        } else {
            GetTempPathW(MAX_PATH, runDir);
            wcscat(runDir, L"CrimsonDB");
        }
        CreateDirectoryW(runDir, NULL);
        sync_asset(appDir, runDir, L"index.html");
        sync_asset(appDir, runDir, L"styles.css");
        sync_asset(appDir, runDir, L"app.js");
    }

    wchar_t dbDir[MAX_PATH];
    swprintf(dbDir, MAX_PATH, L"%ls\\Crimson_DB", runDir);
    CreateDirectoryW(dbDir, NULL);

    // Crear Job Object para asegurar que blood_db_studio.exe muera siempre al cerrar el lanzador
    HANDLE hJob = CreateJobObjectW(NULL, NULL);
    if (hJob) {
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION jeli;
        memset(&jeli, 0, sizeof(jeli));
        jeli.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(hJob, JobObjectExtendedLimitInformation, &jeli, sizeof(jeli));
    }

    PROCESS_INFORMATION srvPi;
    memset(&srvPi, 0, sizeof(srvPi));
    int startedServer = 0;

    if (!is_port_open(PORT)) {
        wchar_t srvExe[MAX_PATH];
        swprintf(srvExe, MAX_PATH, L"%ls\\crimsondb_server.exe", appDir);
        if (!file_exists(srvExe)) {
            MessageBoxW(NULL, L"No se encontró crimsondb_server.exe junto al lanzador.", L"CrimsonDB", MB_OK | MB_ICONERROR);
            WSACleanup();
            return 1;
        }
        STARTUPINFOW si;
        memset(&si, 0, sizeof(si));
        si.cb = sizeof(si);
        si.dwFlags = STARTF_USESHOWWINDOW;
        si.wShowWindow = SW_HIDE;

        if (!CreateProcessW(srvExe, NULL, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, runDir, &si, &srvPi)) {
            MessageBoxW(NULL, L"No se pudo iniciar el servidor local CrimsonDB.", L"CrimsonDB", MB_OK | MB_ICONERROR);
            WSACleanup();
            return 1;
        }
        startedServer = 1;
        if (hJob) AssignProcessToJobObject(hJob, srvPi.hProcess);

        // Esperar hasta 8 segundos (sondeo cada 40ms) a que el puerto 8090 responda
        int ready = 0;
        for (int i = 0; i < 200; i++) {
            if (is_port_open(PORT)) { ready = 1; break; }
            if (WaitForSingleObject(srvPi.hProcess, 40) == WAIT_OBJECT_0) break;
        }
        if (!ready) {
            MessageBoxW(NULL, L"El servidor local CrimsonDB no respondió en el puerto 8090.", L"CrimsonDB", MB_OK | MB_ICONERROR);
            TerminateProcess(srvPi.hProcess, 0);
            CloseHandle(srvPi.hProcess);
            CloseHandle(srvPi.hThread);
            if (hJob) CloseHandle(hJob);
            WSACleanup();
            return 1;
        }
    }

    // Abrir ventana de escritorio limpia con Edge WebApp (sin barra de navegador)
    wchar_t browserExe[MAX_PATH];
    if (find_edge(browserExe, MAX_PATH)) {
        wchar_t tempDir[MAX_PATH];
        GetTempPathW(MAX_PATH, tempDir);

        // Preparar perfil limpio y marcar First Run como completado para evitar el modal FRE de Edge en modo --app
        wchar_t profDir[MAX_PATH], defDir[MAX_PATH], firstRunFile[MAX_PATH], prefsFile[MAX_PATH];
        swprintf(profDir, MAX_PATH, L"%lsCrimsonDB_AppProfile", tempDir);
        CreateDirectoryW(profDir, NULL);
        swprintf(defDir, MAX_PATH, L"%ls\\Default", profDir);
        CreateDirectoryW(defDir, NULL);
        swprintf(firstRunFile, MAX_PATH, L"%ls\\First Run", profDir);
        if (!file_exists(firstRunFile)) {
            HANDLE hf = CreateFileW(firstRunFile, GENERIC_WRITE, 0, NULL, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, NULL);
            if (hf != INVALID_HANDLE_VALUE) CloseHandle(hf);
        }
        swprintf(prefsFile, MAX_PATH, L"%ls\\Preferences", defDir);
        if (!file_exists(prefsFile)) {
            HANDLE hp = CreateFileW(prefsFile, GENERIC_WRITE, 0, NULL, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, NULL);
            if (hp != INVALID_HANDLE_VALUE) {
                const char* prefsJson = "{\"browser\":{\"has_seen_welcome_page\":true,\"check_default_browser\":false},\"first_run_tabs\":[],\"edge\":{\"fre\":{\"has_completed\":true}}}";
                DWORD written = 0;
                WriteFile(hp, prefsJson, (DWORD)strlen(prefsJson), &written, NULL);
                CloseHandle(hp);
            }
        }

        wchar_t cmdLine[1536];
        swprintf(
            cmdLine, 1536,
            L"\"%ls\" --app=http://127.0.0.1:%d --user-data-dir=\"%ls\" --window-size=1320,860 --no-first-run --no-default-browser-check --disable-fre --disable-sync --disable-extensions --disable-features=msEdgeFirstRunExperience,msEdgeFreModal,msEdgeOnRamp,msEdgeAccountConsistency",
            browserExe, PORT, profDir
        );

        STARTUPINFOW bsi;
        PROCESS_INFORMATION bpi;
        memset(&bsi, 0, sizeof(bsi));
        memset(&bpi, 0, sizeof(bpi));
        bsi.cb = sizeof(bsi);

        if (CreateProcessW(NULL, cmdLine, NULL, NULL, FALSE, 0, NULL, runDir, &bsi, &bpi)) {
            // Esperar a que la ventana de Blood DBMS aparezca (incluso si Edge delega a otro proceso)
            int appeared = 0;
            for (int i = 0; i < 80; i++) {
                Sleep(100);
                if (is_blood_window_open()) { appeared = 1; break; }
            }
            if (appeared) {
                while (is_blood_window_open()) {
                    Sleep(400);
                }
            } else {
                WaitForSingleObject(bpi.hProcess, INFINITE);
            }
            CloseHandle(bpi.hProcess);
            CloseHandle(bpi.hThread);
        }
    } else {
        ShellExecuteW(NULL, L"open", L"http://127.0.0.1:8090", NULL, NULL, SW_SHOWNORMAL);
        MessageBoxW(NULL, L"CrimsonDB está abierto en tu navegador.\nPulsa Aceptar cuando termines para detener el servidor.", L"CrimsonDB", MB_OK | MB_ICONINFORMATION);
    }

    if (startedServer) {
        TerminateProcess(srvPi.hProcess, 0);
        CloseHandle(srvPi.hProcess);
        CloseHandle(srvPi.hThread);
    }
    if (hJob) CloseHandle(hJob);
    WSACleanup();
    return 0;
}
