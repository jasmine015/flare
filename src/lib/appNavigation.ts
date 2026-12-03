export type AppView = 'home' | 'admin' | 'login' | 'notes'

type HomeAccessInput = {
  publicMode: boolean | null | undefined
  authenticated: boolean
}

export type HomeGateState = {
  view: Extract<AppView, 'home' | 'login'>
  loginModalOpen: boolean
}

type HomeViewGuardInput = {
  booting: boolean
  currentView: AppView
  canSeeHome: boolean
}

type LocalSnapshotRevealInput = {
  booting: boolean
  adminPath: boolean
  notesPath?: boolean
  homeView: Extract<AppView, 'home' | 'login'>
}

export function canSeeHomeView(input: HomeAccessInput): boolean {
  return Boolean(input.publicMode || input.authenticated)
}

export function getHomeGateView(input: HomeAccessInput): Extract<AppView, 'home' | 'login'> {
  return input.publicMode === false && !input.authenticated ? 'login' : 'home'
}

export function createHomeGateState(input: HomeAccessInput): HomeGateState {
  const view = getHomeGateView(input)
  return {
    view,
    loginModalOpen: view === 'login',
  }
}

export function shouldOpenLoginGate(input: HomeViewGuardInput): boolean {
  return !input.booting && input.currentView === 'home' && !input.canSeeHome
}

export function shouldRevealHomeFromLocalSnapshot(input: LocalSnapshotRevealInput): boolean {
  // 直接打开 /notes 时不能因为本地快照可用就被拉回首页，
  // 否则手点主屏图标进来会莫名跳走。
  return input.booting && !input.adminPath && !input.notesPath && input.homeView === 'home'
}
