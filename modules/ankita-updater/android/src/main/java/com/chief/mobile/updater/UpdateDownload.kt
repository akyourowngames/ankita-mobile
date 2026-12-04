package com.chief.mobile.updater

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.URL
import java.security.MessageDigest
import java.util.Timer
import java.util.TimerTask
import javax.net.ssl.HttpsURLConnection

class UpdateFailure(val code: String) : IOException(code)

data class DownloadPolicy(
  val releaseRoot: String,
  val apkPrefix: String,
  val apkSuffix: String,
  val redirectHosts: Set<String>,
  val maxBytes: Long,
  val maxCacheBytes: Long,
  val connectTimeoutMs: Int,
  val readTimeoutMs: Int,
  val timeoutMs: Long,
  val progressIntervalMs: Long,
  val retentionMs: Long,
  val bufferBytes: Int,
  val maxRedirects: Int
)

data class UpdateRequest(val version: String, val bytes: Long, val sha256: String)
data class VerifiedDownload(val file: File, val request: UpdateRequest)
data class PackageIdentity(val name: String, val version: String?, val code: Long, val minSdk: Int, val signers: Set<String>)

private val STABLE_VERSION = Regex("(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)")
private val SHA256 = Regex("[a-f0-9]{64}")
private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)
private const val HTTPS_PORT = 443
private const val PART_SUFFIX = ".part"
private const val APK_SUFFIX = ".apk"

fun newerVersion(candidate: String, installed: String): Boolean {
  fun parts(value: String): List<Long> {
    if (!STABLE_VERSION.matches(value)) throw UpdateFailure("invalid")
    return value.split('.').map { it.toLongOrNull() ?: throw UpdateFailure("invalid") }
  }
  val next = parts(candidate)
  val current = parts(installed)
  for (index in next.indices) if (next[index] != current[index]) return next[index] > current[index]
  return false
}

fun validatePackage(candidate: PackageIdentity, installed: PackageIdentity, requestedVersion: String, deviceSdk: Int) {
  if (candidate.name != installed.name) throw UpdateFailure("package")
  if (candidate.version != requestedVersion || candidate.code <= installed.code || !newerVersion(requestedVersion, installed.version ?: "")) throw UpdateFailure("version")
  if (candidate.minSdk > deviceSdk) throw UpdateFailure("sdk")
  if (candidate.signers.isEmpty() || candidate.signers != installed.signers) throw UpdateFailure("signer")
}

class DownloadOperation {
  @Volatile private var reason: String? = null
  private var connection: HttpsURLConnection? = null
  private var input: InputStream? = null

  fun check() { reason?.let { throw UpdateFailure(it) } }

  @Synchronized fun attach(value: HttpsURLConnection) { check(); connection = value }
  @Synchronized fun attach(value: InputStream) { check(); input = value }
  @Synchronized fun detach() { connection = null; input = null }

  fun cancel(code: String = "cancelled") {
    val resources = synchronized(this) {
      if (reason == null) reason = code
      Pair(connection, input)
    }
    resources.first?.disconnect()
    try { resources.second?.close() } catch (_: IOException) { }
  }
}

class UpdateDownload(private val policy: DownloadPolicy) {
  fun validate(request: UpdateRequest) {
    if (!STABLE_VERSION.matches(request.version) || request.version.split('.').any { it.toLongOrNull() == null } || !SHA256.matches(request.sha256) || request.bytes <= 0 || request.bytes > policy.maxBytes) throw UpdateFailure("invalid")
  }

  fun source(request: UpdateRequest): URL {
    validate(request)
    return URL("${policy.releaseRoot}/v${request.version}/${policy.apkPrefix}-${request.version}${policy.apkSuffix}")
  }

  fun allowed(url: URL): Boolean {
    val root = URL(policy.releaseRoot)
    if (url.protocol != "https" || url.userInfo != null || url.ref != null) return false
    val port = if (url.port < 0) HTTPS_PORT else url.port
    val rootPort = if (root.port < 0) HTTPS_PORT else root.port
    return (url.host == root.host && port == rootPort && url.path.startsWith(root.path + "/")) || (url.host in policy.redirectHosts && port == HTTPS_PORT)
  }

  fun verify(file: File, request: UpdateRequest, operation: DownloadOperation) {
    validate(request)
    if (!file.isFile) throw UpdateFailure("missing")
    if (file.length() != request.bytes) throw UpdateFailure("integrity")
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { stream ->
      val buffer = ByteArray(policy.bufferBytes)
      var readTotal = 0L
      while (true) {
        operation.check()
        val count = stream.read(buffer)
        if (count < 0) break
        readTotal += count
        if (readTotal > request.bytes) throw UpdateFailure("integrity")
        digest.update(buffer, 0, count)
      }
      if (readTotal != request.bytes) throw UpdateFailure("integrity")
    }
    if (digest.digest().joinToString("") { "%02x".format(it) } != request.sha256) throw UpdateFailure("integrity")
    operation.check()
  }

  fun download(request: UpdateRequest, directory: File, operation: DownloadOperation, progress: (String, Long, Long) -> Unit, validateArchive: (File) -> Unit): VerifiedDownload {
    validate(request)
    operation.check()
    if (!directory.isDirectory && !directory.mkdirs()) throw UpdateFailure("storage")
    val expiry = System.currentTimeMillis() - policy.retentionMs
    directory.listFiles()?.filter { (it.name.endsWith(PART_SUFFIX) || it.name.endsWith(APK_SUFFIX)) && it.lastModified() < expiry }?.forEach { it.delete() }
    val ready = File(directory, request.sha256 + APK_SUFFIX)
    if (ready.exists()) {
      progress("verifying", request.bytes, request.bytes)
      verify(ready, request, operation)
      validateArchive(ready)
      operation.check()
      return VerifiedDownload(ready, request)
    }
    val retained = directory.listFiles()?.sumOf { it.length() } ?: 0L
    if (directory.usableSpace < request.bytes || retained + request.bytes > policy.maxCacheBytes) throw UpdateFailure("storage")
    val partial = try { File.createTempFile("update-", PART_SUFFIX, directory) } catch (_: IOException) { throw UpdateFailure("storage") }
    val timer = Timer("ankita-update-timeout", true)
    timer.schedule(object : TimerTask() { override fun run() { operation.cancel("timeout") } }, policy.timeoutMs)
    try {
      var target = source(request)
      var hops = 0
      while (true) {
        operation.check()
        if (!allowed(target)) throw UpdateFailure("invalid")
        val connection = target.openConnection() as HttpsURLConnection
        try {
          operation.attach(connection)
          connection.instanceFollowRedirects = false
          connection.useCaches = false
          connection.connectTimeout = policy.connectTimeoutMs
          connection.readTimeout = policy.readTimeoutMs
          connection.setRequestProperty("Accept", "application/octet-stream")
          connection.setRequestProperty("Accept-Encoding", "identity")
          connection.setRequestProperty("Cookie", "")
          connection.setRequestProperty("Authorization", "")
          val status = connection.responseCode
          operation.check()
          if (status in REDIRECT_CODES) {
            if (hops++ >= policy.maxRedirects) throw UpdateFailure("invalid")
            val location = connection.getHeaderField("Location") ?: throw UpdateFailure("invalid")
            target = URL(target, location)
            if (!allowed(target)) throw UpdateFailure("invalid")
            continue
          }
          if (status != HttpsURLConnection.HTTP_OK) throw UpdateFailure("http")
          val length = connection.contentLengthLong
          if (length >= 0 && length != request.bytes) throw UpdateFailure("integrity")
          val encoding = connection.contentEncoding
          if (encoding != null && !encoding.equals("identity", ignoreCase = true)) throw UpdateFailure("integrity")
          connection.inputStream.use { stream ->
            operation.attach(stream)
            partial.outputStream().use { output ->
              val digest = MessageDigest.getInstance("SHA-256")
              val buffer = ByteArray(policy.bufferBytes)
              var received = 0L
              var lastProgress = 0L
              progress("downloading", received, request.bytes)
              while (true) {
                operation.check()
                val count = stream.read(buffer)
                if (count < 0) break
                operation.check()
                if (count.toLong() > request.bytes - received) throw UpdateFailure("integrity")
                try { output.write(buffer, 0, count) } catch (_: IOException) { throw UpdateFailure("storage") }
                digest.update(buffer, 0, count)
                received += count
                val now = System.nanoTime() / 1_000_000
                if (now - lastProgress >= policy.progressIntervalMs) { progress("downloading", received, request.bytes); lastProgress = now }
              }
              if (received != request.bytes || digest.digest().joinToString("") { "%02x".format(it) } != request.sha256) throw UpdateFailure("integrity")
              try { output.fd.sync() } catch (_: IOException) { throw UpdateFailure("storage") }
            }
          }
          operation.check()
          progress("verifying", request.bytes, request.bytes)
          validateArchive(partial)
          operation.check()
          if (!partial.renameTo(ready)) throw UpdateFailure("storage")
          return VerifiedDownload(ready, request)
        } finally {
          operation.detach()
          connection.disconnect()
        }
      }
    } catch (error: Exception) {
      operation.check()
      if (error is UpdateFailure) throw error
      throw UpdateFailure("network")
    } finally {
      timer.cancel()
      partial.delete()
    }
  }
}
