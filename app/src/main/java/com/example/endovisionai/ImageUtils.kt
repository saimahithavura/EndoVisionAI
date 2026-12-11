package com.example.endovisionai

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import coil.size.Scale

private const val MAX_DECODED_IMAGE_DIMENSION = 1280

private fun calculateInSampleSize(options: BitmapFactory.Options, maxDimension: Int): Int {
    val maxSide = maxOf(options.outWidth, options.outHeight)
    var inSampleSize = 1
    while (maxSide / inSampleSize > maxDimension) {
        inSampleSize *= 2
    }
    return inSampleSize.coerceAtLeast(1)
}

fun decodeByteArrayDownsampled(
    bytes: ByteArray,
    maxDimension: Int = MAX_DECODED_IMAGE_DIMENSION
): Bitmap? {
    if (bytes.isEmpty()) return null
    return try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        val decodeOpts = BitmapFactory.Options().apply {
            inSampleSize = calculateInSampleSize(bounds, maxDimension)
            if (bounds.outMimeType == "image/jpeg") {
                inPreferredConfig = Bitmap.Config.RGB_565
            }
        }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOpts)
    } catch (_: OutOfMemoryError) {
        System.gc()
        null
    } catch (_: Exception) {
        null
    }
}

fun decodeBase64Image(imageUrl: String?): Bitmap? {
    if (imageUrl.isNullOrBlank()) return null
    if (!imageUrl.startsWith("data:image/")) return null
    // Skip inline SVG placeholder data URIs
    if (imageUrl.startsWith("data:image/svg")) return null
    val commaIdx = imageUrl.indexOf(',')
    if (commaIdx == -1) return null
    return try {
        val base64Part = imageUrl.substring(commaIdx + 1)
        val bytes = Base64.decode(base64Part, Base64.DEFAULT)
        decodeByteArrayDownsampled(bytes)
    } catch (_: OutOfMemoryError) {
        System.gc()
        null
    } catch (_: Exception) {
        null
    }
}

@Composable
fun RadiographImage(
    imageUrl: String?,
    contentDescription: String,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Fit,
    colorFilter: ColorFilter? = null
) {
    val context = LocalContext.current
    val token = NetworkService.getToken()
    val decodedBitmap = remember(imageUrl) { decodeBase64Image(imageUrl) }
    val resolvedUrl = remember(imageUrl) { NetworkService.resolveMediaUrl(imageUrl) }
    var networkLoadFailed by remember(resolvedUrl, token) { mutableStateOf(false) }

    when {
        decodedBitmap != null -> {
            Image(
                bitmap = decodedBitmap.asImageBitmap(),
                contentDescription = contentDescription,
                modifier = modifier,
                contentScale = contentScale,
                colorFilter = colorFilter
            )
        }
        !resolvedUrl.isNullOrBlank() && !resolvedUrl.startsWith("data:image/svg") && !networkLoadFailed -> {
            val request = remember(resolvedUrl, token) {
                ImageRequest.Builder(context)
                    .data(resolvedUrl)
                    .apply {
                        if (!token.isNullOrBlank() && resolvedUrl.startsWith("http")) {
                            addHeader("Authorization", "Bearer $token")
                        }
                    }
                    .size(1024, 1024)
                    .scale(Scale.FIT)
                    .crossfade(true)
                    .build()
            }
            AsyncImage(
                model = request,
                contentDescription = contentDescription,
                modifier = modifier,
                contentScale = contentScale,
                colorFilter = colorFilter,
                onError = { networkLoadFailed = true }
            )
        }
        else -> {
            Box(
                modifier = modifier.background(Color(0xFF0F172A)),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "Dental Radiograph",
                    color = Color(0xFF64748B),
                    fontSize = 13.sp
                )
            }
        }
    }
}
