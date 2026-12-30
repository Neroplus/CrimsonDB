!include "MUI2.nsh"

Name "Blood DBMS"
OutFile "..\releases\Blood_DBMS_Setup_1.0.0.exe"
InstallDir "$LOCALAPPDATA\Programs\Blood DBMS"
InstallDirRegKey HKCU "Software\Blood DBMS" "Install_Dir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "..\assets\blood_db_studio.ico"
!define MUI_UNICON "..\assets\blood_db_studio.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Blood DBMS.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Blood DBMS ahora"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "English"

Section "Blood DBMS" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  File "..\releases\Blood_DBMS_Portable\Blood DBMS.exe"
  File "..\releases\Blood_DBMS_Portable\blood_db_studio.exe"
  File "..\frontend\index.html"
  File "..\frontend\styles.css"
  File "..\frontend\app.js"
  File "..\assets\blood_db_studio.ico"

  CreateDirectory "$INSTDIR\bases_de_datos"

  WriteRegStr HKCU "Software\Blood DBMS" "Install_Dir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS" "DisplayName" "Blood DBMS"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS" "DisplayIcon" "$INSTDIR\Blood DBMS.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS" "Publisher" "Nero"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS" "DisplayVersion" "1.0.0"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\Blood DBMS"
  CreateShortcut "$SMPROGRAMS\Blood DBMS\Blood DBMS.lnk" "$INSTDIR\Blood DBMS.exe" "" "$INSTDIR\blood_db_studio.ico" 0
  CreateShortcut "$SMPROGRAMS\Blood DBMS\Desinstalar Blood DBMS.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Blood DBMS.lnk" "$INSTDIR\Blood DBMS.exe" "" "$INSTDIR\blood_db_studio.ico" 0
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Blood DBMS.lnk"
  Delete "$SMPROGRAMS\Blood DBMS\Blood DBMS.lnk"
  Delete "$SMPROGRAMS\Blood DBMS\Desinstalar Blood DBMS.lnk"
  RMDir "$SMPROGRAMS\Blood DBMS"

  Delete "$INSTDIR\Blood DBMS.exe"
  Delete "$INSTDIR\blood_db_studio.exe"
  Delete "$INSTDIR\index.html"
  Delete "$INSTDIR\styles.css"
  Delete "$INSTDIR\app.js"
  Delete "$INSTDIR\blood_db_studio.ico"
  Delete "$INSTDIR\Uninstall.exe"

  DeleteRegKey HKCU "Software\Blood DBMS"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Blood DBMS"
  RMDir "$INSTDIR"
SectionEnd
