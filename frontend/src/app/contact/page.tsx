import type { Metadata } from "next";
import { ContactView } from "@/components/ContactView";

export const metadata: Metadata = {
  title: "Contact Us | First Solutions",
  description: "Find the First Solutions Cambodia head office and contact the team by phone, email, or Telegram.",
};

export default function ContactPage() {
  return <ContactView />;
}
