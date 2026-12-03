
package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

object SupabaseConnectionTest {

    suspend fun verificar(): String = withContext(Dispatchers.IO) {

        val supabaseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val publishableKey = BuildConfig.SUPABASE_PUBLISHABLE_KEY

        require(supabaseUrl.isNotBlank()) {
            "A URL do Supabase não foi configurada."
        }

        require(publishableKey.isNotBlank()) {
            "A chave publicável não foi configurada."
        }

        val connection = URL("$supabaseUrl/auth/v1/health")
            .openConnection() as HttpURLConnection

        try {
            connection.requestMethod = "GET"
            connection.connectTimeout = 15000
            connection.readTimeout = 15000

            connection.setRequestProperty(
                "apikey",
                publishableKey
            )

            val responseCode = connection.responseCode

            if (responseCode !in 200..299) {
                throw Exception(
                    "Servidor respondeu com HTTP $responseCode."
                )
            }

            "Conexão estabelecida! HTTP $responseCode"

        } finally {
            connection.disconnect()
        }
    }
}
