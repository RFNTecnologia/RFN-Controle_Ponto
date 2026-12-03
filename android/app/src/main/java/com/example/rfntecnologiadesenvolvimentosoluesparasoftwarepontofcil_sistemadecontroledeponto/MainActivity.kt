package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import android.Manifest
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import android.net.Uri
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import java.io.File
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        enableEdgeToEdge()

        setContent {
            MaterialTheme {
                Scaffold(
                    modifier = Modifier.fillMaxSize()
                ) { innerPadding ->

                    Surface(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding),
                        color = MaterialTheme.colorScheme.background
                    ) {
                        TelaInicial()
                    }
                }
            }
        }
    }
}

@Composable
fun TelaInicial() {

    var email by remember { mutableStateOf("") }
    var senha by remember { mutableStateOf("") }

    var mensagem by remember {
        mutableStateOf("Informe seu e-mail e sua senha para entrar.")
    }

    var carregando by remember { mutableStateOf(false) }

    var usuarioAutenticado by remember {
        mutableStateOf<AuthenticatedUser?>(null)
    }

    val coroutineScope = rememberCoroutineScope()

    if (usuarioAutenticado == null) {

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {

            Text(
                text = "PontoFácil",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text("Sistema de Controle de Ponto")

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "RFN Tecnologia",
                style = MaterialTheme.typography.titleMedium
            )

            Spacer(modifier = Modifier.height(36.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("E-mail") },
                singleLine = true,
                enabled = !carregando,
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(16.dp))

            OutlinedTextField(
                value = senha,
                onValueChange = { senha = it },
                label = { Text("Senha") },
                singleLine = true,
                enabled = !carregando,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(24.dp))

            Button(
                onClick = {
                    coroutineScope.launch {

                        carregando = true
                        mensagem = "Verificando acesso..."

                        try {
                            val usuario = AuthenticationRepository.signIn(
                                email = email,
                                password = senha
                            )

                            usuarioAutenticado = usuario
                            senha = ""

                            mensagem = "Acesso autorizado."

                        } catch (e: Exception) {

                            mensagem = "Não foi possível entrar: ${
                                e.message ?: "Erro desconhecido"
                            }"

                        } finally {
                            carregando = false
                        }
                    }
                },
                enabled = !carregando &&
                        email.isNotBlank() &&
                        senha.isNotBlank(),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Entrar")
            }

            Spacer(modifier = Modifier.height(20.dp))

            if (carregando) {
                CircularProgressIndicator()
                Spacer(modifier = Modifier.height(12.dp))
            }

            Text(
                text = mensagem,
                style = MaterialTheme.typography.bodyMedium
            )
        }

    } else {

        PainelInicial(
            usuario = usuarioAutenticado!!,
            carregando = carregando,
            mensagem = mensagem,
            onSair = {
                coroutineScope.launch {

                    carregando = true

                    try {
                        AuthenticationRepository.signOut()

                        usuarioAutenticado = null
                        email = ""
                        senha = ""

                        mensagem = "Você saiu da sua conta."

                    } catch (e: Exception) {

                        mensagem = "Erro ao sair: ${
                            e.message ?: "Erro desconhecido"
                        }"

                    } finally {
                        carregando = false
                    }
                }
            }
        )
    }
}

@Composable
fun PainelInicial(
    usuario: AuthenticatedUser,
    carregando: Boolean,
    mensagem: String,
    onSair: () -> Unit
) {

    val context = LocalContext.current

    var fotoUriPendente by remember {
        mutableStateOf<Uri?>(null)
    }

    var statusFoto by remember {
        mutableStateOf("Nenhuma fotografia capturada.")
    }

    var statusGps by remember {
        mutableStateOf("Localização GPS ainda não obtida.")
    }

    var statusRegistro by remember {
        mutableStateOf("Nenhuma marcação enviada.")
    }

    var enviandoMarcacao by remember {
        mutableStateOf(false)
    }

    var obtendoGps by remember {
        mutableStateOf(false)
    }

    val coroutineScope = rememberCoroutineScope()

    val solicitadorCamera = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { fotoSalva ->

        statusFoto = if (fotoSalva && fotoUriPendente != null) {
            "Fotografia capturada com sucesso!"
        } else {
            fotoUriPendente = null
            "Captura cancelada ou não concluída."
        }
    }

    val nomePerfil = when (usuario.role) {
        "owner" -> "Proprietário"
        "admin" -> "Administrador"
        "hr" -> "Recursos Humanos"
        "employee" -> "Funcionário"
        else -> "Perfil não identificado"
    }

    var statusPermissoes by remember {
        mutableStateOf(
            "As permissões da câmera e do GPS ainda não foram verificadas."
        )
    }

    val solicitadorPermissoes = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { permissoes ->

        val cameraAutorizada =
            permissoes[Manifest.permission.CAMERA] == true

        val gpsPrecisoAutorizado =
            permissoes[Manifest.permission.ACCESS_FINE_LOCATION] == true

        val gpsAproximadoAutorizado =
            permissoes[Manifest.permission.ACCESS_COARSE_LOCATION] == true

        statusPermissoes = when {

            cameraAutorizada && gpsPrecisoAutorizado ->
                "Câmera e localização precisa autorizadas!"

            !cameraAutorizada && !gpsAproximadoAutorizado ->
                "Permissões da câmera e da localização não autorizadas."

            !cameraAutorizada ->
                "A câmera precisa de autorização."

            !gpsPrecisoAutorizado && gpsAproximadoAutorizado ->
                "Localização aproximada autorizada. Precisamos da localização precisa para registrar o ponto."

            else ->
                "Verifique as permissões da câmera e do GPS."
        }
    }

    fun registrarPonto(tipo: AttendanceMarkType) {

        val uriFoto = fotoUriPendente

        if (uriFoto == null) {
            statusRegistro = "Primeiro tire uma fotografia."
            return
        }

        if (enviandoMarcacao) return

        coroutineScope.launch {

            enviandoMarcacao = true
            statusRegistro = "Preparando fotografia..."

            try {

                // 1. Ler a fotografia capturada
                val fotoJpeg = context.contentResolver
                    .openInputStream(uriFoto)
                    ?.use { it.readBytes() }
                    ?: throw IllegalStateException(
                        "Não foi possível acessar a fotografia."
                    )

                require(fotoJpeg.isNotEmpty()) {
                    "A fotografia está vazia."
                }

                require(fotoJpeg.size <= 8 * 1024 * 1024) {
                    "A fotografia ultrapassou o limite de 8 MB. Tire outra foto."
                }

                // 2. Obter uma localização atual
                statusRegistro = "Obtendo localização GPS atual..."

                val localizacao = obterLocalizacaoGPS(context)

                require(
                    localizacao.hasAccuracy() &&
                            localizacao.accuracy > 0f
                ) {
                    "O GPS não informou uma precisão válida."
                }

                // 3. Enviar fotografia e registrar o ponto
                statusRegistro = "Enviando evidência ao Supabase..."

                val resultado = AttendanceRepository.registrarMarcacao(
                    employee = usuario,
                    tipo = tipo,
                    latitude = localizacao.latitude,
                    longitude = localizacao.longitude,
                    accuracyMeters = localizacao.accuracy.toDouble(),
                    fotoJpeg = fotoJpeg
                )

                val nomeTipo = when (tipo) {
                    AttendanceMarkType.ENTRY -> "Entrada"
                    AttendanceMarkType.BREAK_START -> "Início do intervalo"
                    AttendanceMarkType.BREAK_END -> "Fim do intervalo"
                    AttendanceMarkType.EXIT -> "Saída"
                }

                statusRegistro = """
                MARCAÇÃO REGISTRADA COM SUCESSO!

                Tipo: $nomeTipo
                Precisão GPS: ${localizacao.accuracy} metros
                Protocolo: ${resultado.requestId}
            """.trimIndent()

                statusFoto = "Fotografia enviada ao Supabase."
                fotoUriPendente = null

            } catch (e: Exception) {

                statusRegistro = "Falha ao registrar ponto: ${
                    e.message ?: "Erro desconhecido"
                }"

            } finally {
                enviandoMarcacao = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Top,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {

        Text(
            text = "PontoFácil",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold
        )

        Spacer(modifier = Modifier.height(8.dp))

        Text("RFN Tecnologia")

        Spacer(modifier = Modifier.height(32.dp))

        Card(
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {

                Text(
                    text = "Bem-vindo(a)!",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = usuario.fullName,
                    style = MaterialTheme.typography.titleMedium
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text("Perfil: $nomePerfil")
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        when (usuario.role) {

            "owner", "admin" -> {
                Text(
                    text = "Área de Administração",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    "Área destinada à gestão da empresa, " +
                            "funcionários, escalas e registros de ponto."
                )
            }

            "hr" -> {
                Text(
                    text = "Área de Recursos Humanos",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    "Área destinada à gestão de funcionários, " +
                            "ocorrências e acompanhamento de ponto."
                )
            }

            "employee" -> {
                Text(
                    text = "Portal do Colaborador",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    "Área destinada ao registro de ponto " +
                            "e acompanhamento da jornada de trabalho."
                )

                Spacer(modifier = Modifier.height(20.dp))

                Button(
                    onClick = {
                        solicitadorPermissoes.launch(
                            arrayOf(
                                Manifest.permission.CAMERA,
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            )
                        )
                    },
                    enabled = !carregando,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Autorizar câmera e GPS")
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = statusPermissoes,
                    style = MaterialTheme.typography.bodyMedium
                )

                Spacer(modifier = Modifier.height(20.dp))

                Button(
                    onClick = {
                        try {
                            val pasta = File(
                                context.cacheDir,
                                "attendance"
                            ).apply {
                                if (!exists() && !mkdirs()) {
                                    throw IllegalStateException(
                                        "Não foi possível criar a pasta da fotografia."
                                    )
                                }
                            }

                            val arquivo = File(
                                pasta,
                                "ponto_${System.currentTimeMillis()}.jpg"
                            )

                            val uri = FileProvider.getUriForFile(
                                context,
                                "${context.packageName}.fileprovider",
                                arquivo
                            )

                            fotoUriPendente = uri
                            statusFoto = "Abrindo câmera..."

                            solicitadorCamera.launch(uri)

                        } catch (e: Exception) {
                            fotoUriPendente = null
                            statusFoto = "Erro ao abrir câmera: ${
                                e.message ?: "Erro desconhecido"
                            }"
                        }
                    },
                    enabled = !carregando,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Abrir câmera e tirar foto")
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = statusFoto,
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(modifier = Modifier.height(20.dp))

                Button(
                    onClick = {
                        coroutineScope.launch {

                            obtendoGps = true
                            statusGps = "Obtendo localização GPS..."

                            try {
                                val localizacao = obterLocalizacaoGPS(context)

                                statusGps = String.format(
                                    java.util.Locale.US,
                                    "Localização obtida com sucesso!\n" +
                                            "Latitude: %.6f\n" +
                                            "Longitude: %.6f\n" +
                                            "Precisão: %.1f metros",
                                    localizacao.latitude,
                                    localizacao.longitude,
                                    localizacao.accuracy
                                )

                            } catch (e: Exception) {

                                statusGps = "Não foi possível obter GPS: ${
                                    e.message ?: "Erro desconhecido"
                                }"

                            } finally {
                                obtendoGps = false
                            }
                        }
                    },
                    enabled = !carregando && !obtendoGps,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        if (obtendoGps) "Obtendo GPS..." else "Obter localização GPS"
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = statusGps,
                    style = MaterialTheme.typography.bodyMedium
                )

                Spacer(modifier = Modifier.height(24.dp))

                Text(
                    text = "Registro de Ponto",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(12.dp))

                Text("Selecione o tipo de marcação:")

                Spacer(modifier = Modifier.height(12.dp))

                Button(
                    onClick = {
                        registrarPonto(AttendanceMarkType.ENTRY)
                    },
                    enabled = !carregando &&
                            !enviandoMarcacao &&
                            fotoUriPendente != null,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Registrar Entrada")
                }

                Spacer(modifier = Modifier.height(8.dp))

                Button(
                    onClick = {
                        registrarPonto(AttendanceMarkType.BREAK_START)
                    },
                    enabled = !carregando &&
                            !enviandoMarcacao &&
                            fotoUriPendente != null,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Iniciar Intervalo")
                }

                Spacer(modifier = Modifier.height(8.dp))

                Button(
                    onClick = {
                        registrarPonto(AttendanceMarkType.BREAK_END)
                    },
                    enabled = !carregando &&
                            !enviandoMarcacao &&
                            fotoUriPendente != null,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Encerrar Intervalo")
                }

                Spacer(modifier = Modifier.height(8.dp))

                Button(
                    onClick = {
                        registrarPonto(AttendanceMarkType.EXIT)
                    },
                    enabled = !carregando &&
                            !enviandoMarcacao &&
                            fotoUriPendente != null,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Registrar Saída")
                }

                Spacer(modifier = Modifier.height(16.dp))

                if (enviandoMarcacao) {
                    CircularProgressIndicator()
                    Spacer(modifier = Modifier.height(12.dp))
                }

                Text(
                    text = statusRegistro,
                    style = MaterialTheme.typography.bodyMedium
                )

            }

            else -> {
                Text("Perfil não identificado.")
            }
        }

        Spacer(modifier = Modifier.height(32.dp))

        Button(
            onClick = onSair,
            enabled = !carregando,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Sair da conta")
        }

        if (carregando) {
            Spacer(modifier = Modifier.height(12.dp))
            CircularProgressIndicator()
        }

        Spacer(modifier = Modifier.height(16.dp))

        Text(
            text = mensagem,
            style = MaterialTheme.typography.bodyMedium
        )
    }
}

@Preview(showBackground = true)
@Composable
fun TelaInicialPreview() {
    MaterialTheme {
        Column(
            modifier = Modifier.padding(24.dp)
        ) {
            Text("PontoFácil")
            Text("Prévia da tela inicial")
        }
    }
}
