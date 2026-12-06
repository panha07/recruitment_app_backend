"use client";

import type { FormEvent } from "react";
import { Building2, Camera, Mail, MapPin, Phone, Send, Users } from "lucide-react";
import { PublicShell } from "./PublicShell";
import { usePublicLanguage } from "./usePublicLanguage";

const email = "limhoung.charles.sturt@gmail.com";
const officialContactUrl = "https://www.firstsolutions-hr.com/contact";
const mapUrl = "https://www.google.com/maps/place/First+Solutions+(Cambodia)+Co.,Ltd/@11.5244198,104.9083168,1134m/data=!3m2!1e3!4b1!4m6!3m5!1s0x310950ffffffffff:0x526bc2dd85b81e52!8m2!3d11.5244198!4d104.9108917!16s%2Fg%2F11hbv8gds4";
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

  function openEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    const replyEmail = String(fields.get("email") ?? "").trim();
    const telegram = String(fields.get("telegram") ?? "").trim();
    const message = String(fields.get("message") ?? "").trim();
    const body = [message, "", name, replyEmail, ...(telegram ? [`Telegram: ${telegram}`] : [])].join("\r\n");
    const subject = encodeURIComponent(t("Website inquiry"));
    window.location.href = `mailto:${email}?subject=${subject}&body=${encodeURIComponent(body)}`;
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
              <p className="muted" id="contact-message-help">{t("This opens an email draft for you to review and send.")}</p>
            </div>
            <form className="contact-form" onSubmit={openEmail} aria-describedby="contact-message-help">
              <label>
                {t("Your name")}
                <input className="input" name="name" autoComplete="name" required maxLength={120} />
              </label>
              <label>
                {t("Your email")}
                <input className="input" name="email" type="email" autoComplete="email" required maxLength={254} />
              </label>
              <label className="contact-form__wide">
                {t("Telegram username (optional)")}
                <input className="input" name="telegram" autoComplete="off" maxLength={64} />
              </label>
              <label className="contact-form__wide">
                {t("Message")}
                <textarea className="textarea" name="message" rows={5} required maxLength={2000} />
              </label>
              <div className="contact-form__wide career-job__actions">
                <button type="submit" className="btn btn--primary">
                  <Mail size={16} aria-hidden="true" /> {t("Open email draft")}
                </button>
                <a className="btn" href={officialContactUrl}>{t("Use the official contact form")}</a>
              </div>
            </form>
          </section>
        </div>

        <section className="pub-section" aria-labelledby="contact-channels">
          <div className="pub-section__head"><h2 id="contact-channels">{t("Social and Telegram channels")}</h2></div>
          <div className="career-directory">
            {channels.map(({ name, platform, href, Icon }) => (
              <a className="career-directory__link" href={href} key={href}>
                <span className="career-icon"><Icon size={19} aria-hidden="true" /></span>
                <span><strong>{name}</strong><small>{platform}</small></span>
              </a>
            ))}
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
