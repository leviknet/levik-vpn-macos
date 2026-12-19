import { contextBridge, ipcRenderer, webUtils } from "electron";
import { DESKTOP_LOCALE_ARGUMENT } from "../desktop-core/shared/locale";
import { IPC } from "../shared/contracts";
import type { AppSettings, AppSnapshot, AppTab, DiagnosisSummary, LevikDesktopApi } from "../shared/contracts";

const localeArgument = [...process.argv].reverse().find((argument) => argument.startsWith(DESKTOP_LOCALE_ARGUMENT));
const api: LevikDesktopApi = {
  locale: localeArgument === DESKTOP_LOCALE_ARGUMENT + "en" ? "en" : "ru",
  snapshot: () => ipcRenderer.invoke(IPC.snapshot) as Promise<AppSnapshot>,
  login: (openExternal = true) => ipcRenderer.invoke(IPC.login, openExternal),
  cancelLogin: () => ipcRenderer.invoke(IPC.cancelLogin),
  logout: () => ipcRenderer.invoke(IPC.logout),
  answerApproval: (id: string, number: number | null) => ipcRenderer.invoke(IPC.answerApproval, id, number),
  refreshAccount: () => ipcRenderer.invoke(IPC.refreshAccount),
  selectSubscription: (subscriptionId) => ipcRenderer.invoke(IPC.selectSubscription, subscriptionId),
  selectServer: (serverId) => ipcRenderer.invoke(IPC.selectServer, serverId),
  selectCountry: (countryCode) => ipcRenderer.invoke(IPC.selectCountry, countryCode),
  selectAutomatic: () => ipcRenderer.invoke(IPC.selectAutomatic),
  connect: () => ipcRenderer.invoke(IPC.connect),
  disconnect: () => ipcRenderer.invoke(IPC.disconnect),
  pauseVpn: (minutes) => ipcRenderer.invoke(IPC.pauseVpn, minutes),
  connectGuest: (invite) => ipcRenderer.invoke(IPC.connectGuest, invite),
  disconnectGuest: () => ipcRenderer.invoke(IPC.disconnectGuest),
  importGuestInvite: () => ipcRenderer.invoke(IPC.importGuestInvite),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke(IPC.updateSettings, patch),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  listProcesses: () => ipcRenderer.invoke(IPC.listProcesses),
  selectExecutable: () => ipcRenderer.invoke(IPC.selectExecutable),
  pingServers: () => ipcRenderer.invoke(IPC.pingServers),
  revokeDevice: (subscriptionId, deviceId) => ipcRenderer.invoke(IPC.revokeDevice, subscriptionId, deviceId),
  personalPaymentMethods: () => ipcRenderer.invoke(IPC.personalPaymentMethods),
  payPersonalIp: (order) => ipcRenderer.invoke(IPC.payPersonalIp, order),
  setSubscriptionShield: (subscriptionId, enabled) => ipcRenderer.invoke(IPC.setSubscriptionShield, subscriptionId, enabled),
  authorizeActivation: (code) => ipcRenderer.invoke(IPC.authorizeActivation, code),
  signInWithPairingCode: (code) => ipcRenderer.invoke(IPC.signInWithPairingCode, code),
  createDevicePairing: () => ipcRenderer.invoke(IPC.createDevicePairing),
  devicePairingStatus: (id) => ipcRenderer.invoke(IPC.devicePairingStatus, id),
  cancelDevicePairing: (id) => ipcRenderer.invoke(IPC.cancelDevicePairing, id),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  downloadUpdate: () => ipcRenderer.invoke(IPC.downloadUpdate),
  installUpdate: () => ipcRenderer.invoke(IPC.installUpdate),
  createSupportReport: (includeLog = false) => ipcRenderer.invoke(IPC.createSupportReport, includeLog) as Promise<string>,
  serviceTrial: (action, id) => ipcRenderer.invoke(IPC.serviceTrial, action, id) as Promise<DiagnosisSummary>,
  cancelDiagnosis: () => ipcRenderer.invoke(IPC.cancelDiagnosis),
  diagnose: (site) => ipcRenderer.invoke(IPC.diagnose, site) as Promise<DiagnosisSummary>,
  applyDiagnosisAction: (action) => ipcRenderer.invoke(IPC.applyDiagnosisAction, action),
  dismissAnnouncement: (id) => ipcRenderer.invoke(IPC.dismissAnnouncement, id),
  openCabinet: (target) => ipcRenderer.invoke(IPC.openCabinet, target),
  refreshRemote: () => ipcRenderer.invoke(IPC.refreshRemote),
  sendRemoteCommand: (deviceId, command) => ipcRenderer.invoke(IPC.sendRemoteCommand, deviceId, command),
  openRemoteNote: (commandId) => ipcRenderer.invoke(IPC.openRemoteNote, commandId),
  setHomeRoad: (enabled) => ipcRenderer.invoke(IPC.setHomeRoad, enabled),
  refreshDrop: () => ipcRenderer.invoke(IPC.refreshDrop),
  sendDropFiles: async (deviceId, files) => {
    if (files === null) return ipcRenderer.invoke(IPC.sendDropFiles, deviceId, null);
    // Only File objects backed by a native file selection have a path.
    const paths = files.map((file) => webUtils.getPathForFile(file)).filter(Boolean);
    if (paths.length) await ipcRenderer.invoke(IPC.sendDropFiles, deviceId, paths);
  },
  hasSystemDropFiles: (files) => files.some((file) => webUtils.getPathForFile(file) !== ""),
  answerDrop: (transferId, answer, code) => ipcRenderer.invoke(IPC.answerDrop, transferId, answer, code),
  controlDrop: (transferId, action) => ipcRenderer.invoke(IPC.controlDrop, transferId, action),
  chooseDropFolder: () => ipcRenderer.invoke(IPC.chooseDropFolder),
  showDropFiles: (transferId) => ipcRenderer.invoke(IPC.showDropFiles, transferId),
  onSnapshot(listener) {
    const wrapped = (_event: Electron.IpcRendererEvent, snapshot: AppSnapshot) => listener(snapshot);
    ipcRenderer.on(IPC.snapshotChanged, wrapped);
    return () => ipcRenderer.removeListener(IPC.snapshotChanged, wrapped);
  },
  onNavigate(listener) {
    const wrapped = (_event: Electron.IpcRendererEvent, tab: AppTab) => listener(tab);
    ipcRenderer.on(IPC.navigate, wrapped);
    return () => ipcRenderer.removeListener(IPC.navigate, wrapped);
  },
};

contextBridge.exposeInMainWorld("levik", Object.freeze(api));
