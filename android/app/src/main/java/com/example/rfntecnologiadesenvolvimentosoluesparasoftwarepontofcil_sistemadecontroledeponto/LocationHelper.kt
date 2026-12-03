package com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Looper
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

@SuppressLint("MissingPermission")
suspend fun obterLocalizacaoGPS(context: Context): Location =
    withTimeout(60_000L) {

        suspendCancellableCoroutine { continuation ->

            val gerenteLocalizacao =
                context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

            val permissaoPrecisa = context.checkSelfPermission(
                Manifest.permission.ACCESS_FINE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED

            if (!permissaoPrecisa) {
                continuation.resumeWithException(
                    SecurityException(
                        "A permissão de localização precisa não foi concedida."
                    )
                )
                return@suspendCancellableCoroutine
            }

            val gpsAtivado = gerenteLocalizacao.isProviderEnabled(
                LocationManager.GPS_PROVIDER
            )

            if (!gpsAtivado) {
                continuation.resumeWithException(
                    IllegalStateException(
                        "O GPS está desligado. Ative a localização do celular."
                    )
                )
                return@suspendCancellableCoroutine
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {

                val cancelamento = CancellationSignal()

                continuation.invokeOnCancellation {
                    cancelamento.cancel()
                }

                try {
                    gerenteLocalizacao.getCurrentLocation(
                        LocationManager.GPS_PROVIDER,
                        cancelamento,
                        context.mainExecutor
                    ) { localizacao ->

                        if (!continuation.isActive) {
                            return@getCurrentLocation
                        }

                        if (localizacao != null) {
                            continuation.resume(localizacao)
                        } else {
                            continuation.resumeWithException(
                                IllegalStateException(
                                    "O GPS não conseguiu determinar sua localização. " +
                                            "Tente novamente em um local aberto."
                                )
                            )
                        }
                    }
                } catch (e: Exception) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(e)
                    }
                }

            } else {

                val ouvinte = object : LocationListener {

                    override fun onLocationChanged(location: Location) {
                        gerenteLocalizacao.removeUpdates(this)

                        if (continuation.isActive) {
                            continuation.resume(location)
                        }
                    }

                    override fun onProviderDisabled(provider: String) {
                        gerenteLocalizacao.removeUpdates(this)

                        if (continuation.isActive) {
                            continuation.resumeWithException(
                                IllegalStateException("O GPS foi desligado.")
                            )
                        }
                    }

                    override fun onProviderEnabled(provider: String) {}

                    @Deprecated("Deprecated in Android")
                    override fun onStatusChanged(
                        provider: String?,
                        status: Int,
                        extras: Bundle?
                    ) {}
                }

                continuation.invokeOnCancellation {
                    gerenteLocalizacao.removeUpdates(ouvinte)
                }

                try {
                    gerenteLocalizacao.requestSingleUpdate(
                        LocationManager.GPS_PROVIDER,
                        ouvinte,
                        Looper.getMainLooper()
                    )
                } catch (e: Exception) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(e)
                    }
                }
            }
        }
    }
