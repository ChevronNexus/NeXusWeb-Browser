import { installCefNexusBridge } from './cefNexus'

// Must execute before App.jsx and lazy components capture `const nexus = window.nexus`
installCefNexusBridge()
