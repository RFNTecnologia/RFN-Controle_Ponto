package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.storage.storage
import android.os.Build
import io.github.jan.supabase.postgrest.from
import io.ktor.http.ContentType
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.ZoneId
import java.time.LocalDate
import java.util.UUID

enum class AttendanceMarkType(val databaseValue: String) {
    ENTRY("entry"),
    BREAK_START("break_start"),
    BREAK_END("break_end"),
    EXIT("exit")
}

data class AttendanceSubmission(
    val requestId: String,
    val photoPath: String,
    val markType: AttendanceMarkType
)

@Serializable
private data class AttendanceRecordInsert(
    @SerialName("employee_id")
    val employeeId: String,

    @SerialName("mark_type")
    val markType: String,

    @SerialName("location_lat")
    val latitude: Double,

    @SerialName("location_lng")
    val longitude: Double,

    @SerialName("location_accuracy_m")
    val accuracyMeters: Double,

    @SerialName("photo_path")
    val photoPath: String,

    @SerialName("client_request_id")
    val clientRequestId: String,

    @SerialName("collector_id")
    val collectorId: String,

    @SerialName("device_label")
    val deviceLabel: String,

    @SerialName("device_platform")
    val devicePlatform: String,

    @SerialName("app_version")
    val appVersion: String
)

object AttendanceRepository {

    private const val BUCKET = "attendance-evidence"
    private const val MAX_PHOTO_SIZE = 8 * 1024 * 1024

    suspend fun registrarMarcacao(
        employee: AuthenticatedUser,
        tipo: AttendanceMarkType,
        latitude: Double,
        longitude: Double,
        accuracyMeters: Double,
        fotoJpeg: ByteArray
    ): AttendanceSubmission {

        require(employee.id.isNotBlank()) {
            "Usuário não identificado."
        }

        require(employee.companyId.isNotBlank()) {
            "Empresa não identificada."
        }

        require(latitude in -90.0..90.0) {
            "Latitude inválida."
        }

        require(longitude in -180.0..180.0) {
            "Longitude inválida."
        }

        require(accuracyMeters > 0.0) {
            "Precisão do GPS inválida."
        }

        require(fotoJpeg.isNotEmpty()) {
            "A fotografia não pode estar vazia."
        }

        require(fotoJpeg.size <= MAX_PHOTO_SIZE) {
            "A fotografia ultrapassa o limite de 8 MB."
        }

        val client = SupabaseClientProvider.client

        // Confirma que o usuário da sessão é o mesmo do perfil.
        val currentUser = client.auth.currentUserOrNull()
            ?: throw IllegalStateException(
                "Sua sessão expirou. Entre novamente."
            )

        require(currentUser.id == employee.id) {
            "O usuário autenticado não corresponde ao perfil."
        }

        val requestId = UUID.randomUUID().toString()

        val dataAtual = LocalDate.now(
            ZoneId.of("America/Bahia")
        )

        val mes = dataAtual.monthValue
            .toString()
            .padStart(2, '0')

        // Estrutura: empresa/colaborador/ano/mês/arquivo.jpg
        val photoPath = "${employee.companyId}/" +
                "${employee.id}/" +
                "${dataAtual.year}/" +
                "$mes/" +
                "$requestId.jpg"

        // Primeiro envia a fotografia para o bucket privado.
        client.storage[BUCKET].upload(
            path = photoPath,
            data = fotoJpeg
        ) {
            contentType = ContentType.Image.JPEG
        }

        // Depois registra a marcação no banco.
        // O trigger do banco gera NSR, horário e hash.
        val registro = AttendanceRecordInsert(
            employeeId = employee.id,
            markType = tipo.databaseValue,
            latitude = latitude,
            longitude = longitude,
            accuracyMeters = accuracyMeters,
            photoPath = photoPath,
            clientRequestId = requestId,
            collectorId = "rfn-android",
            deviceLabel = Build.MODEL ?: "Android",
            devicePlatform = "Android",
            appVersion = BuildConfig.VERSION_NAME
        )

        client.postgrest["attendance_records"].insert(registro)

        return AttendanceSubmission(
            requestId = requestId,
            photoPath = photoPath,
            markType = tipo
        )
    }
}
