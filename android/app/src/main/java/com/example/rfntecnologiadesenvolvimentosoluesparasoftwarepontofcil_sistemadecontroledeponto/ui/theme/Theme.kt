
package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// IDENTIDADE VISUAL RFN TECNOLOGIA

private val AzulRFN = Color(0xFF168BFF)
private val AzulClaroRFN = Color(0xFF65B5FF)
private val PretoRFN = Color(0xFF080D16)
private val GrafiteRFN = Color(0xFF111927)
private val PrataRFN = Color(0xFFBFC8D5)
private val BrancoRFN = Color(0xFFFFFFFF)

// TEMA ESCURO

private val DarkColorScheme = darkColorScheme(
    primary = AzulRFN,
    onPrimary = BrancoRFN,
    secondary = PrataRFN,
    onSecondary = PretoRFN,
    tertiary = AzulClaroRFN,
    background = PretoRFN,
    onBackground = BrancoRFN,
    surface = GrafiteRFN,
    onSurface = BrancoRFN
)

// TEMA CLARO

private val LightColorScheme = lightColorScheme(
    primary = AzulRFN,
    onPrimary = BrancoRFN,
    secondary = Color(0xFF526477),
    onSecondary = BrancoRFN,
    tertiary = AzulClaroRFN,
    background = Color(0xFFF4F7FB),
    onBackground = PretoRFN,
    surface = BrancoRFN,
    onSurface = PretoRFN
)

// TEMA PRINCIPAL DO PONTOFÁCIL

@Composable
fun PontoFacilTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) {
        DarkColorScheme
    } else {
        LightColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
