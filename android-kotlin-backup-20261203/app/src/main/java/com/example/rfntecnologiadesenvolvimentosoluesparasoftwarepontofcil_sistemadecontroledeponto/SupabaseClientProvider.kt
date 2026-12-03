package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.storage.Storage

object SupabaseClientProvider {

    val client by lazy {

        val supabaseUrl = BuildConfig.SUPABASE_URL
        val publishableKey = BuildConfig.SUPABASE_PUBLISHABLE_KEY

        require(supabaseUrl.isNotBlank()) {
            "SUPABASE_URL não foi configurada."
        }

        require(publishableKey.isNotBlank()) {
            "SUPABASE_PUBLISHABLE_KEY não foi configurada."
        }

        createSupabaseClient(
            supabaseUrl = supabaseUrl,
            supabaseKey = publishableKey
        ) {
            install(Auth)
            install(Postgrest)
            install(Storage)
        }
    }
}
