package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
private data class ProfileRecord(
    val id: String,

    @SerialName("company_id")
    val companyId: String,

    val role: String,

    @SerialName("full_name")
    val fullName: String,

    val active: Boolean
)

data class AuthenticatedUser(
    val id: String,
    val companyId: String,
    val fullName: String,
    val role: String
)

object AuthenticationRepository {

    suspend fun signIn(
        email: String,
        password: String
    ): AuthenticatedUser {

        val emailLimpo = email.trim()

        require(emailLimpo.isNotBlank()) {
            "Informe seu e-mail."
        }

        require(password.isNotBlank()) {
            "Informe sua senha."
        }

        val client = SupabaseClientProvider.client
        val auth = client.auth

        // Primeira validação: autenticação pelo Supabase Auth.
        auth.signInWith(Email) {
            this.email = emailLimpo
            this.password = password
        }

        val user = auth.currentUserOrNull()
            ?: throw IllegalStateException(
                "Não foi possível recuperar a sessão do usuário."
            )

        // Segunda validação: localizar o perfil vinculado ao usuário.
        val profiles = client
            .from("profiles")
            .select(
                columns = Columns.list(
                    "id",
                    "company_id",
                    "role",
                    "full_name",
                    "active"
                )
            ) {
                filter {
                    eq("id", user.id)
                }
            }
            .decodeList<ProfileRecord>()

        val profile = profiles.singleOrNull()

        if (profile == null) {
            auth.signOut()

            throw IllegalStateException(
                "Seu usuário foi autenticado, mas não possui um cadastro de perfil. Procure o administrador."
            )
        }

        // Terceira validação: situação do cadastro.
        if (!profile.active) {
            auth.signOut()

            throw IllegalStateException(
                "Seu cadastro está inativo. Procure o administrador."
            )
        }

        // Quarta validação: função autorizada no sistema.
        val perfisPermitidos = setOf(
            "owner",
            "admin",
            "hr",
            "employee"
        )

        if (profile.role !in perfisPermitidos) {
            auth.signOut()

            throw IllegalStateException(
                "Seu perfil não possui uma função válida no sistema."
            )
        }

        if (profile.companyId.isBlank()) {
            auth.signOut()

            throw IllegalStateException(
                "Seu cadastro não possui vínculo com uma empresa."
            )
        }

        return AuthenticatedUser(
            id = profile.id,
            companyId = profile.companyId,
            fullName = profile.fullName,
            role = profile.role
        )
    }

    suspend fun signOut() {
        SupabaseClientProvider.client.auth.signOut()
    }
}
