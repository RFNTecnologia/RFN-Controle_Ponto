
const {
    app,
    BrowserWindow,
    protocol,
    net,
    session,
    shell
} = require('electron');

const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const APP_ORIGIN = 'app://bundle';
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

let mainWindow = null;

// Registra um protocolo local seguro antes da inicialização.
protocol.registerSchemesAsPrivileged([
    {
        scheme: 'app',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            stream: true
        }
    }
]);

function registrarProtocolo() {
    protocol.handle('app', async (request) => {
        try {
            const url = new URL(request.url);

            if (url.host !== 'bundle') {
                return new Response('Endereço não permitido.', {
                    status: 403
                });
            }

            if (!['GET', 'HEAD'].includes(request.method)) {
                return new Response('Método não permitido.', {
                    status: 405
                });
            }

            const caminho = decodeURIComponent(url.pathname);
            const relativo = caminho.replace(/^[/\\]+/, '') || 'index.html';
            const arquivo = path.resolve(DIST_DIR, relativo);
            const verificacao = path.relative(DIST_DIR, arquivo);

            if (
                verificacao.startsWith('..') ||
                path.isAbsolute(verificacao)
            ) {
                return new Response('Acesso negado.', {
                    status: 403
                });
            }

            if (!fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) {
                return new Response('Arquivo não encontrado.', {
                    status: 404
                });
            }

            return net.fetch(pathToFileURL(arquivo).toString());

        } catch (error) {
            console.error('Erro ao carregar arquivo:', error);

            return new Response('Erro ao carregar o aplicativo.', {
                status: 500
            });
        }
    });
}

function configurarPermissoes() {
    const permissoesPermitidas = new Set([
        'media',
        'geolocation'
    ]);

    const pertenceAoApp = (origem) => {
        try {
            return new URL(origem).origin === APP_ORIGIN;
        } catch {
            return false;
        }
    };

    session.defaultSession.setPermissionRequestHandler(
        (webContents, permission, callback, details) => {
            const origem =
                details?.requestingUrl || webContents.getURL();

            const permitido =
                pertenceAoApp(origem) &&
                permissoesPermitidas.has(permission);

            callback(permitido);
        }
    );

    session.defaultSession.setPermissionCheckHandler(
        (_webContents, permission, origem) => {
            return (
                pertenceAoApp(origem) &&
                permissoesPermitidas.has(permission)
            );
        }
    );
}

function abrirJanela() {
    mainWindow = new BrowserWindow({
        width: 1366,
        height: 900,
        minWidth: 950,
        minHeight: 650,
        show: false,
        autoHideMenuBar: true,
        backgroundColor: '#f4f6fa',

        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true
        }
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        try {
            const destino = new URL(url);

            if (destino.protocol === 'https:') {
                shell.openExternal(destino.href).catch(console.error);
            }
        } catch (error) {
            console.error('Link externo inválido:', error);
        }

        return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
        try {
            const destino = new URL(url);

            if (destino.origin !== APP_ORIGIN) {
                event.preventDefault();

                if (destino.protocol === 'https:') {
                    shell.openExternal(destino.href).catch(console.error);
                }
            }
        } catch {
            event.preventDefault();
        }
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    mainWindow.loadURL(`${APP_ORIGIN}/`).catch((error) => {
        console.error('Não foi possível abrir o PontoFácil:', error);
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

const instanciaUnica = app.requestSingleInstanceLock();

if (!instanciaUnica) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) {
                mainWindow.restore();
            }

            mainWindow.show();
            mainWindow.focus();
        }
    });

    app.whenReady().then(() => {
        app.setAppUserModelId(
            'br.com.rfntecnologia.pontofacil.desktop'
        );

        registrarProtocolo();
        configurarPermissoes();
        abrirJanela();

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                abrirJanela();
            }
        });
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') {
            app.quit();
        }
    });
}
