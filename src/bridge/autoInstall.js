import { installTauriNexusBridge } from './tauriNexus'

// Must execute before App.jsx and lazy components capture `const nexus = window.nexus`
installTauriNexusBridge()
