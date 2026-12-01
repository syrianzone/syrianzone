package zone.syrian.android

import android.app.Application
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.svg.SvgDecoder
import dagger.hilt.android.HiltAndroidApp
import okhttp3.OkHttpClient
import javax.inject.Inject

@HiltAndroidApp
class SyrianZoneApplication :
    Application(),
    SingletonImageLoader.Factory {
    @Inject lateinit var okHttpClient: OkHttpClient

    /** Images share the API's HTTP client and keep a disk cache, so a photo seen once isn't downloaded again. */
    override fun newImageLoader(context: PlatformContext): ImageLoader =
        ImageLoader
            .Builder(context)
            .components {
                // Images keep their own disk cache; leaving the HTTP cache to API
                // responses keeps the offline fallback from being evicted by photos.
                val imageClient = okHttpClient.newBuilder().cache(null).build()
                add(OkHttpNetworkFetcherFactory(callFactory = { imageClient }))
                // The section icons are the website's SVGs, bundled in assets.
                add(SvgDecoder.Factory())
            }.diskCache {
                DiskCache
                    .Builder()
                    .directory(cacheDir.resolve("images"))
                    .maxSizeBytes(IMAGE_CACHE_BYTES)
                    .build()
            }.build()

    private companion object {
        const val IMAGE_CACHE_BYTES = 64L * 1024 * 1024
    }
}
