package com.chief.mobile.tls

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.ProtocolException
import java.net.SocketTimeoutException
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.X509TrustManager

private const val MODULE_NAME = "AnkitaTls"
private const val READ_CHUNK_BYTES = 8192
private const val PIN_HEX_LENGTH = 64 // SHA-256 rendered as 64 lowercase hex characters.
private const val CONTEXT_CACHE = 4 // Pinned TLS contexts kept per app process.
private const val STREAM_LINE_BYTES = 512 * 1024 // Bytes per JSON frame line; a larger line ends the stream.
private val ALLOWED_METHODS = setOf("GET", "POST", "DELETE")

class TlsFailure(code: String) : CodedException(code, code, null)

/**
 * HTTPS requests for the paired desktop companion. The pin is required: the
 * connection is trusted only if one certificate in the server chain hashes to
 * that pin and signed the leaf. There is no system-trust fallback here.
 */
class AnkitaTlsModule : Module() {
  private val contexts = object : LinkedHashMap<String, SSLContext>(CONTEXT_CACHE, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, SSLContext>?) = size > CONTEXT_CACHE
  }
  private val active = ConcurrentHashMap<String, HttpsURLConnection>()

  override fun definition() = ModuleDefinition {
    Name(MODULE_NAME)

    // Expo's suspend functions accept at most eight parameters, so the two
    // timeouts travel together as [connectMs, readMs].
    AsyncFunction("request") Coroutine { requestId: String, url: String, method: String, headers: Map<String, String>, body: String?, pin: String, maxBytes: Double, timeouts: List<Double> ->
      withContext(Dispatchers.IO) { perform(requestId, url, method, headers, body, pin, maxBytes, timeouts.getOrNull(0) ?: 0.0, timeouts.getOrNull(1) ?: 0.0) }
    }

    AsyncFunction("cancel") Coroutine { requestId: String ->
      withContext(Dispatchers.IO) { active.remove(requestId)?.disconnect() }
    }

    // Live call frames: NDJSON lines pushed by the desktop over the same pinned
    // TLS connection. WebSocket clients cannot use the scanned certificate.
    Events("stream")
    AsyncFunction("stream") Coroutine { requestId: String, url: String, headers: Map<String, String>, pin: String, timeouts: List<Double> ->
      withContext(Dispatchers.IO) { streamFrames(requestId, url, headers, pin, timeouts.getOrNull(0) ?: 0.0, timeouts.getOrNull(1) ?: 0.0) }
    }
  }

  private fun streamFrames(requestId: String, url: String, headers: Map<String, String>, pin: String, connectMs: Double, readMs: Double): Boolean {
    val normalizedPin = normalizePin(pin) ?: throw TlsFailure("pin")
    val timeoutMs = if (connectMs.isFinite() && connectMs > 0) connectMs.toInt() else 15000
    val readMsValue = if (readMs.isFinite() && readMs > 0) readMs.toInt() else 20000
    var connection: HttpsURLConnection? = null
    try {
      val opened = URL(url).openConnection() as HttpsURLConnection
      connection = opened
      active[requestId] = opened
      opened.instanceFollowRedirects = false
      opened.connectTimeout = timeoutMs
      opened.readTimeout = readMsValue
      opened.requestMethod = "GET"
      opened.sslSocketFactory = context(normalizedPin).socketFactory
      for ((name, value) in headers) opened.setRequestProperty(name, value)
      if (opened.responseCode !in 200..299) throw TlsFailure("status")
      opened.inputStream.use { input ->
        val reader = input.bufferedReader(Charsets.UTF_8)
        while (true) {
          val line = reader.readLine() ?: break
          if (line.isEmpty()) continue
          if (line.length > STREAM_LINE_BYTES) throw TlsFailure("size")
          sendEvent("stream", mapOf<String, Any>("requestId" to requestId, "line" to line))
        }
      }
      return true
    } catch (error: TlsFailure) {
      throw error
    } catch (error: SocketTimeoutException) {
      throw TlsFailure("timeout")
    } catch (error: SSLException) {
      throw TlsFailure("untrusted")
    } catch (error: java.io.IOException) {
      throw TlsFailure("closed")
    } catch (error: Exception) {
      throw TlsFailure("network")
    } finally {
      active.remove(requestId)
      try { connection?.disconnect() } catch (_: Exception) {}
    }
  }

  private fun perform(requestId: String, url: String, method: String, headers: Map<String, String>, body: String?, pin: String, maxBytes: Double, connectMs: Double, readMs: Double): Map<String, Any> {
    val verb = method.uppercase()
    if (verb !in ALLOWED_METHODS) throw TlsFailure("method")
    if (!maxBytes.isFinite() || maxBytes <= 0 || maxBytes > Int.MAX_VALUE) throw TlsFailure("size")
    val limit = maxBytes.toInt()
    val normalizedPin = normalizePin(pin) ?: throw TlsFailure("pin")
    val timeoutMs = if (connectMs.isFinite() && connectMs > 0) connectMs.toInt() else 15000
    val readMsValue = if (readMs.isFinite() && readMs > 0) readMs.toInt() else 20000
    var connection: HttpsURLConnection? = null
    var succeeded = false
    try {
      val opened = URL(url).openConnection() as HttpsURLConnection
      connection = opened
      active[requestId] = opened
      opened.instanceFollowRedirects = false
      opened.connectTimeout = timeoutMs
      opened.readTimeout = readMsValue
      opened.requestMethod = verb
      opened.sslSocketFactory = context(normalizedPin).socketFactory
      for ((name, value) in headers) opened.setRequestProperty(name, value)
      if (body != null) {
        opened.doOutput = true
        opened.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      }
      val status = opened.responseCode
      val stream = if (status in 200..299) opened.inputStream else opened.errorStream
      val buffer = ByteArrayOutputStream()
      val chunk = ByteArray(READ_CHUNK_BYTES)
      var total = 0L
      stream?.use { input ->
        while (true) {
          val read = input.read(chunk)
          if (read < 0) break
          total += read
          if (total > limit) throw TlsFailure("size")
          buffer.write(chunk, 0, read)
        }
      }
      succeeded = true
      return mapOf(
        "status" to status.toDouble(),
        "body" to buffer.toString("UTF-8"),
        "contentType" to (opened.contentType ?: "")
      )
    } catch (error: TlsFailure) {
      throw error
    } catch (error: SocketTimeoutException) {
      throw TlsFailure("timeout")
    } catch (error: SSLException) {
      throw TlsFailure("untrusted")
    } catch (error: ProtocolException) {
      throw TlsFailure("method")
    } catch (error: java.io.IOException) {
      throw TlsFailure("network")
    } catch (error: Exception) {
      throw TlsFailure("network")
    } finally {
      active.remove(requestId)
      if (!succeeded) connection?.disconnect()
    }
  }

  private fun context(pin: String): SSLContext = synchronized(contexts) {
    contexts[pin] ?: SSLContext.getInstance("TLS").apply {
      init(null, arrayOf<X509TrustManager>(PinnedTrust(pin)), SecureRandom())
    }.also { contexts[pin] = it }
  }
}

private fun normalizePin(value: String?): String? {
  val normalized = value?.replace(":", "")?.trim()?.lowercase().orEmpty()
  if (normalized.length != PIN_HEX_LENGTH || normalized.any { it !in '0'..'9' && it !in 'a'..'f' }) return null
  return normalized
}

private fun hash(certificate: X509Certificate): String =
  MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString("") { "%02x".format(it) }

private class PinnedTrust(private val pin: String) : X509TrustManager {
  override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) =
    throw CertificateException("This connection is for servers only.")

  override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()

  override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
    if (chain.isEmpty()) throw CertificateException("The computer sent no certificate.")
    val pinned = chain.firstOrNull { hash(it) == pin } ?: throw CertificateException("The computer certificate does not match the scanned code.")
    pinned.checkValidity()
    val leaf = chain[0]
    leaf.checkValidity()
    leaf.verify(pinned.publicKey)
  }
}
