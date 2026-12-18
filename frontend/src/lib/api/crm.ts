import { apiFetch } from "./client";

export interface ClientContactItem {
  id?: number;
  client_id?: number;
  name: string;
  email?: string;
  phone?: string;
  title?: string;
  is_primary?: boolean;
  is_active?: boolean;
}

export interface ClientItem {
  id: number;
  code: string;
  name: string;
  industry: string;
  status: string;
  company_reg?: string;
  address?: string;
  logo_url?: string;
  company_email?: string;
  telegram?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_position?: string;
  contacts?: ClientContactItem[];
  referral_source?: string;
  agreement_file_url?: string;
  account_manager_id?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface ClientCreatePayload {
  name: string;
  industry?: string;
  company_reg?: string;
  address?: string;
  logo_url?: string;
  company_email?: string;
  telegram?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_position?: string;
  contacts?: ClientContactItem[];
  referral_source?: string;
  agreement_file_url?: string;
  status?: string;
}

export interface AgreementItem {
  id: number;
  agreement_code: string;
  client_id: number;
  status: string;
  fee_type: string;
  fee_value: number;
  currency: string;
}

export async function fetchClients(): Promise<{ items: ClientItem[] }> {
  return apiFetch<{ items: ClientItem[] }>("/clients");
}

export async function uploadClientAsset(file: File, kind: "logo" | "agreement"): Promise<string> {
  const auth = await apiFetch<{
    token: string;
    expire: number;
    signature: string;
    publicKey: string;
  }>("/clients/imagekit-auth");
  const form = new FormData();
  form.append("file", file);
  form.append("fileName", file.name);
  form.append("folder", `/clients/${kind === "logo" ? "logos" : "agreements"}`);
  form.append("publicKey", auth.publicKey);
  form.append("token", auth.token);
  form.append("expire", String(auth.expire));
  form.append("signature", auth.signature);
  const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
    method: "POST",
    body: form,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.message || "ImageKit upload failed");
  if (!result.url) throw new Error("ImageKit did not return a file URL");
  return result.url as string;
}

export async function createClient(payload: ClientCreatePayload): Promise<ClientItem> {
  return apiFetch<ClientItem>("/clients", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateClient(
  clientId: number,
  payload: Partial<ClientCreatePayload>
): Promise<ClientItem> {
  return apiFetch<ClientItem>(`/clients/${clientId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAgreements(): Promise<{ items: AgreementItem[] }> {
  return apiFetch<{ items: AgreementItem[] }>("/agreements");
}
