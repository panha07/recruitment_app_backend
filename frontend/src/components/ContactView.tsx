"use client";

import React, { useState } from "react";
import { Building2, Camera, CheckCircle2, Mail, MapPin, Phone, Send, Users } from "lucide-react";
import { sendPublicContactEmail } from "@/lib/api";
import { PublicShell } from "./PublicShell";
import { usePublicLanguage } from "./usePublicLanguage";

const email = "limhoung.charles.sturt@gmail.com";
const officialContactUrl = "https://www.firstsolutions-hr.com/contact";
const mapUrl = "https://www.google.com/maps/place/First+Solutions+(Cambodia)+Co.,Ltd/@11.5244198,104.9083168,1134m/data=!3m2!1e3!4b1!4m6!1m5!1s0x310950ffffffffff:0x526bc2dd85b81e52!8m2!3d11.5244198!4d104.9108917!16s%2Fg%2F11hbv8gds4";
const channels = [
  { name: "First Solutions – Cambodia", platform: "Facebook", href: "https://www.facebook.com/FS211314", Icon: Users },
  { name: "First Solutions – Recruitment", platform: "Facebook", href: "https://www.facebook.com/profile.php?id=100063526512569", Icon: Users },
  { name: "firstsolutionsrecruitment", platform: "Instagram", href: "https://www.instagram.com/firstsolutionsrecruitment/", Icon: Camera },
  { name: "First Solutions (Cambodia) Co., Ltd.", platform: "LinkedIn", href: "https://www.linkedin.com/company/first-solutions-cambodia-co-ltd/", Icon: Building2 },
  { name: "First Solutions – Jobs", platform: "Telegram", href: "https://t.me/fistsolutionshr", Icon: Send },
  { name: "First Solutions – Cambodia", platform: "Telegram", href: "https://t.me/firstsolutionskh", Icon: Send },
];

export function ContactView() {
  const { t } = usePublicLanguage();
  const [name, setName] = useState("");
  const [replyEmail, setReplyEmail] = useState("");
  const [telegram, setTelegram] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    email_sent: boolean;
    telegram_sent: boolean;
    recipient: string;
    mailtoHref: string;
  } | null>(null);

  function buildMailtoHref() {
    const body = [
      message.trim(),
      "",
      name.trim(),
      replyEmail.trim(),
      ...(telegram.trim() ? [`Telegram: ${telegram.trim()}`] : []),
    ].join("\r\n");
    const mailSubject = encodeURIComponent(subject.trim() || t("Website inquiry"));
    return `mailto:${email}?subject=${mailSubject}&body=${encodeURIComponent(body)}`;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);

    if (name.trim().length < 2) {
      setError(t("Please enter your name."));
      return;
    }
    if (!replyEmail.trim().includes("@")) {
      setError(t("Please enter a valid email address."));
      return;
    }
    if (message.trim().length < 3) {
      setError(t("Please enter your message before sending."));
      return;
    }

    const fallbackMailto = buildMailtoHref();
    setSending(true);
    try {
      const res = await sendPublicContactEmail({
        name: name.trim(),
        email: replyEmail.trim(),
        telegram: telegram.trim() || undefined,
        subject: subject.trim() || undefined,
        message: message.trim(),
      });
      setResult({
        email_sent: res.email_sent,
        telegram_sent: res.telegram_sent,
        recipient: res.recipient || email,
        mailtoHref: fallbackMailto,
      });
      if (res.email_sent) {
        setName("");
        setReplyEmail("");
        setTelegram("");
        setSubject("");
        setMessage("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not send your message."));
    } finally {
      setSending(false);
    }
  }

  return (
    <PublicShell>
      <section className="career-hero career-hero--jobs" aria-labelledby="contact-title">
        <div className="career-frame career-hero__inner">
          <h1 id="contact-title">{t("Contact Us")}</h1>
          <p>{t("Contact First Solutions Cambodia for recruitment, HR consulting, or candidate support.")}</p>
        </div>
      </section>

      <div className="career-frame contact-page">
        <div className="contact-page__grid">
          <section className="card contact-card" aria-labelledby="contact-office">
            <h2 id="contact-office">{t("Head Office")}</h2>
            <address className="contact-details">
              <div>
                <span className="career-icon"><MapPin size={20} aria-hidden="true" /></span>
                <div>
                  <strong>{t("Address")}</strong>
                  <a href={mapUrl}>{t("#4A1, St. 22BT, Boeung Tumpun, Mean Chey, Phnom Penh, Cambodia")}</a>
                </div>
              </div>
              <div>
                <span className="career-icon"><Phone size={20} aria-hidden="true" /></span>
                <div className="contact-phone">
                  <strong>{t("Phone")}</strong>

                  <div>
                    <a href="tel:+85512204990">+855 12 204 990</a>
                    <a> , </a>
                    <a href="tel:+85569211314">+855 69 211 314</a>
                  </div>
                </div>
              </div>
              <div>
                <span className="career-icon"><Mail size={20} aria-hidden="true" /></span>
                <div>
                  <strong>{t("Email")}</strong>
                  <a href={`mailto:${email}`}>{email}</a>
                </div>
              </div>
            </address>
          </section>

          <section className="card contact-card" aria-labelledby="contact-message">
            <div>
              <h2 id="contact-message">{t("Send us a message")}</h2>
              <p className="muted" id="contact-message-help">
                {t("Send your inquiry directly to {email}.", { email })}
              </p>
            </div>
            <form className="contact-form" onSubmit={(e) => void handleSubmit(e)} aria-describedby="contact-message-help">
              <label>
                {t("Your name")}
                <input
                  className="input"
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                {t("Your email")}
                <input
                  className="input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={replyEmail}
                  onChange={(e) => setReplyEmail(e.target.value)}
                />
              </label>
              <label>
                {t("Subject (optional)")}
                <input
                  className="input"
                  name="subject"
                  autoComplete="off"
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t("Recruitment / Support inquiry")}
                />
              </label>
              <label>
                {t("Telegram username (optional)")}
                <input
                  className="input"
                  name="telegram"
                  autoComplete="off"
                  maxLength={64}
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="@username"
                />
              </label>
              <label className="contact-form__wide">
                {t("Message")}
                <textarea
                  className="textarea"
                  name="message"
                  rows={5}
                  required
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </label>

              {error && (
                <div
                  className="contact-form__wide"
                  role="alert"
                  style={{
                    color: "var(--bad)",
                    background: "var(--bad-soft)",
                    borderRadius: 12,
                    padding: "10px 14px",
                    fontSize: "var(--fs-sm)",
                  }}
                >
                  {error}
                </div>
              )}

              {result && (
                <div
                  className="contact-form__wide"
                  role="status"
                  style={{
                    color: result.email_sent ? "var(--good)" : "var(--ink)",
                    background: result.email_sent ? "rgba(190, 242, 100, 0.2)" : "var(--well)",
                    border: "1px solid var(--line)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    display: "grid",
                    gap: 8,
                    fontSize: "var(--fs-sm)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                    <CheckCircle2 size={16} />
                    {result.email_sent
                      ? t("Your message has been sent to {email}.", { email: result.recipient })
                      : t("Inquiry forwarded to our Telegram team. Add SMTP credentials in .env to also deliver directly via email.")}
                  </div>
                  {!result.email_sent && (
                    <div>
                      <a className="btn btn--sm" href={result.mailtoHref}>
                        <Mail size={13} /> {t("Also open in your email app")}
                      </a>
                    </div>
                  )}
                </div>
              )}

              <div className="contact-form__wide career-job__actions">
                <button type="submit" className="btn btn--primary" disabled={sending}>
                  <Send size={15} aria-hidden="true" />{" "}
                  {sending ? t("Sending...") : t("Send Message")}
                </button>
                <a className="btn" href={buildMailtoHref()}>
                  <Mail size={15} aria-hidden="true" /> {t("Open email app")}
                </a>
                <a className="btn" href={officialContactUrl}>{t("Use the official contact form")}</a>
              </div>
            </form>
          </section>
        </div>

        <section className="pub-section" aria-labelledby="contact-channels">
          <div className="pub-section__head"><h2 id="contact-channels">{t("Social and Telegram channels")}</h2></div>
          <div className="career-directory">
            {channels.map(({ name: channelName, platform, href, Icon }) => (
              <a className="career-directory__link" href={href} key={href}>
                <span className="career-icon"><Icon size={19} aria-hidden="true" /></span>
                <span><strong>{channelName}</strong><small>{platform}</small></span>
              </a>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
