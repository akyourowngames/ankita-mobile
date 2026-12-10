package com.chief.mobile.updater

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

private const val APK_MIME = "application/vnd.android.package-archive"
private const val FILE_PROVIDER_SUFFIX = ".FileSystemFileProvider"

class AnkitaUpdaterModule : Module() {
  private val lock = Any()
  private var active: Pair<String?, DownloadOperation>? = null
  private var cancelledId: String? = null
  private var ready: VerifiedDownload? = null
  @Volatile private var destroyed = false
  private val downloader = UpdateDownload(DownloadPolicy(
    releaseRoot = "https://github.com/${BuildConfig.REPOSITORY}/releases/download",
    apkPrefix = BuildConfig.APK_PREFIX,
    apkSuffix = BuildConfig.APK_SUFFIX,
    redirectHosts = BuildConfig.REDIRECT_HOSTS.split(',').toSet(),
    maxBytes = BuildConfig.MAX_APK_BYTES,
    maxCacheBytes = BuildConfig.MAX_CACHE_BYTES,
    connectTimeoutMs = BuildConfig.CONNECT_TIMEOUT_MS.toInt(),
    readTimeoutMs = BuildConfig.READ_TIMEOUT_MS.toInt(),
    timeoutMs = BuildConfig.DOWNLOAD_TIMEOUT_MS,
    progressIntervalMs = BuildConfig.PROGRESS_INTERVAL_MS,
    retentionMs = BuildConfig.RETENTION_MS,
    bufferBytes = BuildConfig.BUFFER_BYTES.toInt(),
    maxRedirects = BuildConfig.MAX_REDIRECTS.toInt()
  ))

  override fun definition() = ModuleDefinition {
    Name(BuildConfig.MODULE_NAME)
    Events(BuildConfig.PROGRESS_EVENT)

    AsyncFunction("download") Coroutine { requestId: String, version: String, bytes: Double, sha256: String ->
      exclusive(requestId) { operation ->
        withContext(Dispatchers.IO) {
          if (!bytes.isFinite() || bytes != bytes.toLong().toDouble()) throw UpdateFailure("invalid")
          val request = UpdateRequest(version, bytes.toLong(), sha256)
          downloader.validate(request)
          val context = appContext.reactContext ?: throw UpdateFailure("cancelled")
          if (!newerVersion(version, installedIdentity().version ?: "")) throw UpdateFailure("version")
          val result = downloader.download(request, File(context.cacheDir, BuildConfig.CACHE_DIRECTORY), operation, { phase, received, total ->
            if (!destroyed) sendEvent(BuildConfig.PROGRESS_EVENT, mapOf("requestId" to requestId, "phase" to phase, "received" to received, "total" to total))
          }, { file -> validateArchive(file, version) })
          operation.check()
          synchronized(lock) {
            if (destroyed || cancelledId == requestId) throw UpdateFailure("cancelled")
            ready = result
          }
          mapOf("version" to version, "bytes" to bytes)
        }
      }
    }

    AsyncFunction("cancel") Coroutine { requestId: String ->
      val operation = synchronized(lock) { cancelledId = requestId; active?.takeIf { it.first == requestId }?.second }
      withContext(Dispatchers.IO) { operation?.cancel() }
    }

    AsyncFunction("install") Coroutine { ->
      exclusive(null) { operation ->
        val artifact = synchronized(lock) { ready } ?: throw UpdateFailure("missing")
        withContext(Dispatchers.IO) {
          try {
            downloader.verify(artifact.file, artifact.request, operation)
            validateArchive(artifact.file, artifact.request.version)
          } catch (error: Exception) {
            synchronized(lock) { ready = null }
            throw error
          }
        }
        withContext(Dispatchers.Main) {
          operation.check()
          if (destroyed) throw UpdateFailure("cancelled")
          val activity = appContext.currentActivity ?: throw UpdateFailure("launch")
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) "permission-required"
          else {
            try {
              val uri = FileProvider.getUriForFile(activity, activity.packageName + FILE_PROVIDER_SUFFIX, artifact.file)
              activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, APK_MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
              "installation-requested"
            } catch (_: Exception) { throw UpdateFailure("launch") }
          }
        }
      }
    }

    AsyncFunction("openSettings") Coroutine { ->
      withContext(Dispatchers.Main) {
        if (synchronized(lock) { ready } == null) throw CodedException("missing", "missing", null)
        val activity = appContext.currentActivity ?: throw CodedException("launch", "launch", null)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          try { activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", activity.packageName, null))) }
          catch (_: Exception) { throw CodedException("permission", "permission", null) }
        }
      }
    }

    OnDestroy {
      val operation = synchronized(lock) { destroyed = true; active?.second }
      if (operation != null) Thread({ operation.cancel() }, "${BuildConfig.MODULE_NAME}-cancel").start()
    }
  }

  private suspend fun <T> exclusive(requestId: String?, action: suspend (DownloadOperation) -> T): T {
    val operation = synchronized(lock) {
      if (destroyed) throw CodedException("cancelled", "cancelled", null)
      if (active != null) throw CodedException("busy", "busy", null)
      if (requestId != null && requestId == cancelledId) throw CodedException("cancelled", "cancelled", null)
      DownloadOperation().also { active = Pair(requestId, it) }
    }
    try { return action(operation) }
    catch (error: CancellationException) { withContext(kotlinx.coroutines.NonCancellable + Dispatchers.IO) { operation.cancel() }; throw error }
    catch (error: Exception) {
      val code = (error as? UpdateFailure)?.code ?: "network"
      throw CodedException(code, code, null)
    }
    finally { synchronized(lock) { if (active?.second === operation) active = null } }
  }

  @Suppress("DEPRECATION")
  private fun signatureFlags(): Int = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  private fun installedIdentity(): PackageIdentity {
    val context = appContext.reactContext ?: throw UpdateFailure("cancelled")
    return identity(context.packageManager.getPackageInfo(context.packageName, signatureFlags()))
  }

  private fun validateArchive(file: File, version: String) {
    val context = appContext.reactContext ?: throw UpdateFailure("cancelled")
    val info = context.packageManager.getPackageArchiveInfo(file.absolutePath, signatureFlags()) ?: throw UpdateFailure("package")
    validatePackage(identity(info), installedIdentity(), version, Build.VERSION.SDK_INT)
  }

  @Suppress("DEPRECATION")
  private fun identity(info: PackageInfo): PackageIdentity {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.signingInfo?.apkContentsSigners else info.signatures
    val signers = signatures?.map { signature -> MessageDigest.getInstance("SHA-256").digest(signature.toByteArray()).joinToString("") { "%02x".format(it) } }?.toSet() ?: emptySet()
    val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
    return PackageIdentity(info.packageName, info.versionName, code, info.applicationInfo?.minSdkVersion ?: throw UpdateFailure("package"), signers)
  }
}
