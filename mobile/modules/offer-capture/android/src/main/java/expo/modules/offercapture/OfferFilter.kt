package expo.modules.offercapture

/**
 * First, cheap privacy gate that runs before anything is written to disk.
 * Only text that looks like an offer is kept; OTPs and personal chats never are.
 * The JS parser applies the full rules afterwards.
 */
object OfferFilter {
  private val offerSignal = Regex(
    """(\b(coupon|promo\s?code|voucher|cash\s?back|discount|offer|deal|sale|use code|apply code|flat|bogo)\b|\d{1,2}\s?%\s?off|(₹|\brs\.?|\binr)\s?\d[\d,]*\s?(off|cashback))""",
    RegexOption.IGNORE_CASE
  )

  private val otpPatterns = listOf(
    Regex("""(otp|one[\s-]?time[\s-]?(password|pin|code)|verification\s+code|security\s+code|passcode|login\s+code)[^₹\d]{0,30}?\b\d{4,8}\b""", RegexOption.IGNORE_CASE),
    Regex("""\b\d{4,8}\b[^₹\d]{0,30}?\bis\s+(your|the)\s+(otp|one[\s-]?time|verification\s+code|code)""", RegexOption.IGNORE_CASE)
  )

  /** Personal messengers: never read, even if a chat mentions a discount. */
  val ignoredPackages = setOf(
    "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms",
    "com.facebook.orca", "com.instagram.android", "com.snapchat.android", "com.discord",
    "com.Slack", "com.microsoft.teams", "com.google.android.dialer", "com.android.dialer",
    "com.google.android.apps.dynamite"
  )

  /** SMS apps: only business senders (DLT headers like "JD-HDFCBK-S" / "HDFCBK") are read. */
  val smsAppPackages = setOf(
    "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms",
    "com.android.messaging", "com.oneplus.mms", "com.truecaller"
  )

  private val businessSender = Regex("""^([A-Z]{2}-)?[A-Z0-9]{5,8}(-[A-Z])?$""")
  private val phoneNumber = Regex("""^\+?\d[\d\s-]{6,}$""")

  fun isOtp(text: String): Boolean = otpPatterns.any { it.containsMatchIn(text) }

  fun looksLikeOffer(text: String): Boolean = !isOtp(text) && offerSignal.containsMatchIn(text)

  fun isBusinessSender(sender: String?): Boolean {
    if (sender.isNullOrBlank()) return false
    val s = sender.trim()
    return !phoneNumber.matches(s) && businessSender.matches(s.uppercase()) && s == s.uppercase()
  }

  fun isPhoneNumber(sender: String?): Boolean = sender != null && phoneNumber.matches(sender.trim())
}
