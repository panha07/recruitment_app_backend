"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ExternalLink,
  FileText,
  Hash,
  Link2,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  createTelegramChannel,
  createTelegramTopicChannel,
  fetchTelegramChannels,
  fetchTelegramDeliveries,
  MasterDataItem,
  retryTelegramDelivery,
  softDeleteTelegramChannel,
  syncTelegramCategoryTopics,
  TelegramChannelItem,
  TelegramDeliveryItem,
  updateTelegramChannel,
} from "@/lib/api";
import {
  EmptyState,
  FilterTabs,
  FilterToolbar,
  SelectCheckbox,
} from "./AdminListControls";
import { AdminPagination, usePagination } from "./AdminPagination";
import { ConfirmModal } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { SearchableSelect } from "./SearchableSelect";

type TelegramPanelTab = "topics" | "deliveries";
type DrawerMode = "create-topic" | "link-topic" | "edit-topic";

function formatTimestamp(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusPillStyle(status: string, isActive?: boolean): React.CSSProperties {
  if (status === "sent" || isActive === true) {
    return {
      background: "var(--lime-soft, rgba(190, 242, 100, 0.25))",
      color: "var(--ink)",
      border: "1px solid rgba(132, 204, 22, 0.35)",
    };
  }
  if (status === "failed") {
    return {
      background: "var(--bad-soft, rgba(239, 68, 68, 0.12))",
      color: "var(--bad, #dc2626)",
      border: "1px solid rgba(239, 68, 68, 0.25)",
    };
  }
  return {
    background: "var(--surface-2, rgba(15, 23, 42, 0.05))",
    color: "var(--ink-2)",
    border: "1px solid var(--line)",
  };
}

export function TelegramTopicsPanel({
  isLiveConnected,
  categories,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  categories: MasterDataItem[];
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
}) {
  const [subTab, setSubTab] = useState<TelegramPanelTab>("topics");
  const [channels, setChannels] = useState<TelegramChannelItem[]>([]);
  const [deliveries, setDeliveries] = useState<TelegramDeliveryItem[]>([]);
  const [defaultChatId, setDefaultChatId] = useState<string>("");
  const [botConfigured, setBotConfigured] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [topicSearch, setTopicSearch] = useState("");
  const [deliverySearch, setDeliverySearch] = useState("");
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<string>("all");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create-topic");
  const [editingChannel, setEditingChannel] = useState<TelegramChannelItem | null>(null);
  const [jobCategoryInput, setJobCategoryInput] = useState("");
  const [chatIdInput, setChatIdInput] = useState("");
  const [topicNameInput, setTopicNameInput] = useState("");
  const [topicThreadIdInput, setTopicThreadIdInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<TelegramChannelItem | null>(null);

  const loadTelegramData = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [channelsRes, deliveriesRes] = await Promise.all([
        fetchTelegramChannels(),
        fetchTelegramDeliveries(),
      ]);
      setChannels(channelsRes.items || []);
      setDefaultChatId(channelsRes.default_chat_id || "");
      setBotConfigured(Boolean(channelsRes.bot_configured));
      setDeliveries(deliveriesRes.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Telegram topic settings.");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadTelegramData();
    });
    return () => {
      active = false;
    };
  }, [loadTelegramData]);

  const mappedCategorySet = useMemo(() => {
    return new Set(channels.map((ch) => ch.job_category.trim().toLowerCase()));
  }, [channels]);

  const suggestedCategories = useMemo(() => {
    const base = categories
      .filter((item) => item.is_active)
      .map((item) => item.label.trim())
      .filter(Boolean);
    const channelNames = channels
      .map((ch) => ch.job_category.trim())
      .filter((name) => Boolean(name) && name.toUpperCase() !== "DEFAULT");
    const ordered = [...base, ...channelNames, "DEFAULT"];
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const label of ordered) {
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(label);
      }
    }
    return unique;
  }, [categories, channels]);

  const unmappedActiveCount = useMemo(() => {
    return categories.filter(
      (item) => item.is_active && !mappedCategorySet.has(item.label.trim().toLowerCase()),
    ).length;
  }, [categories, mappedCategorySet]);

  const handleSyncCategoryTopics = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await syncTelegramCategoryTopics();
      setChannels(res.items || []);
      const createdCount = res.created?.length ?? 0;
      const failedCount = res.failed?.length ?? 0;
      if (createdCount > 0) {
        onShowToast(
          `Synced ${createdCount} new Telegram ${createdCount === 1 ? "topic" : "topics"} from job categories.`,
        );
      } else if (failedCount > 0) {
        setError(res.failed[0]?.error || "Some category topics failed to sync.");
      } else {
        onShowToast("All active job categories already have Telegram topics.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync category topics.");
    } finally {
      setSaving(false);
    }
  };

  const filteredChannels = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (ch) =>
        ch.job_category.toLowerCase().includes(q) ||
        ch.chat_id.toLowerCase().includes(q) ||
        (ch.description || "").toLowerCase().includes(q) ||
        String(ch.topic_thread_id || "general").includes(q),
    );
  }, [channels, topicSearch]);

  const filteredDeliveries = useMemo(() => {
    const q = deliverySearch.trim().toLowerCase();
    return deliveries.filter((d) => {
      if (deliveryStatusFilter !== "all" && d.status !== deliveryStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.job_category.toLowerCase().includes(q) ||
        d.chat_id.toLowerCase().includes(q) ||
        d.status.toLowerCase().includes(q) ||
        String(d.application_id).includes(q) ||
        String(d.candidate_id).includes(q) ||
        (d.error_message || "").toLowerCase().includes(q)
      );
    });
  }, [deliveries, deliverySearch, deliveryStatusFilter]);

  const failedDeliveryCount = useMemo(
    () => deliveries.filter((d) => d.status === "failed").length,
    [deliveries],
  );

  const topicPagination = usePagination(filteredChannels, {
    initialPageSize: 10,
    resetKey: topicSearch,
  });

  const deliveryPagination = usePagination(filteredDeliveries, {
    initialPageSize: 10,
    resetKey: `${deliverySearch}:${deliveryStatusFilter}`,
  });

  const openCreateTopicDrawer = (presetCategory?: string) => {
    const category = presetCategory ?? "";
    setDrawerMode("create-topic");
    setEditingChannel(null);
    setJobCategoryInput(category);
    setTopicNameInput(category && category.toUpperCase() !== "DEFAULT" ? category : "");
    setChatIdInput(defaultChatId || channels[0]?.chat_id || "");
    setTopicThreadIdInput("");
    setDescriptionInput(category ? `Telegram topic for ${category} CVs` : "");
    setIsActiveInput(true);
    setFormError(null);
    setDrawerOpen(true);
  };

  const openLinkTopicDrawer = (presetCategory?: string) => {
    setDrawerMode("link-topic");
    setEditingChannel(null);
    setJobCategoryInput(presetCategory ?? "");
    setTopicNameInput("");
    setChatIdInput(defaultChatId || channels[0]?.chat_id || "");
    setTopicThreadIdInput("");
    setDescriptionInput(
      presetCategory?.toUpperCase() === "DEFAULT" ? "# General fallback topic" : "",
    );
    setIsActiveInput(true);
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (channel: TelegramChannelItem) => {
    setDrawerMode("edit-topic");
    setEditingChannel(channel);
    setJobCategoryInput(channel.job_category);
    setTopicNameInput("");
    setChatIdInput(channel.chat_id);
    setTopicThreadIdInput(
      channel.topic_thread_id !== null && channel.topic_thread_id !== undefined
        ? String(channel.topic_thread_id)
        : "",
    );
    setDescriptionInput(channel.description || "");
    setIsActiveInput(channel.is_active);
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleSaveTopicDrawer = async (event: React.FormEvent) => {
    event.preventDefault();
    const jobCategory = jobCategoryInput.trim();
    const chatId = chatIdInput.trim();
    if (!jobCategory) {
      setFormError("Job category is required (for example HR, IT, or DEFAULT).");
      return;
    }

    if (drawerMode === "create-topic") {
      if (jobCategory.toUpperCase() === "DEFAULT") {
        setFormError("Use 'Link Existing Topic' with a blank Thread ID to map the # General DEFAULT fallback.");
        return;
      }
      if (!chatId && !defaultChatId) {
        setFormError("Enter the Telegram supergroup Chat ID (e.g. -1001234567890).");
        return;
      }
    } else if (!chatId) {
      setFormError("Telegram supergroup Chat ID is required.");
      return;
    }

    let parsedThreadId: number | null = null;
    if (drawerMode !== "create-topic" && topicThreadIdInput.trim()) {
      const numeric = Number(topicThreadIdInput.trim());
      if (!Number.isInteger(numeric) || numeric <= 0) {
        setFormError("Topic Thread ID must be a positive integer, or leave blank for # General.");
        return;
      }
      parsedThreadId = numeric;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (drawerMode === "create-topic") {
        const created = await createTelegramTopicChannel({
          job_category: jobCategory,
          chat_id: chatId || undefined,
          topic_name: topicNameInput.trim() || jobCategory,
          description: descriptionInput.trim() || undefined,
        });
        onShowToast(
          `Created Telegram topic "${created.job_category}" (Thread #${created.topic_thread_id ?? "—"}).`,
        );
      } else if (drawerMode === "edit-topic" && editingChannel) {
        const updated = await updateTelegramChannel(editingChannel.id, {
          job_category: jobCategory,
          chat_id: chatId,
          topic_thread_id: parsedThreadId,
          description: descriptionInput.trim(),
          is_active: isActiveInput,
        });
        onShowToast(`Updated Telegram route "${updated.job_category}".`);
      } else {
        const created = await createTelegramChannel({
          job_category: jobCategory,
          chat_id: chatId,
          topic_thread_id: parsedThreadId,
          description: descriptionInput.trim(),
          is_active: isActiveInput,
        });
        onShowToast(`Linked "${created.job_category}" to Telegram.`);
      }
      setDrawerOpen(false);
      await loadTelegramData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save Telegram topic mapping.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (channel: TelegramChannelItem) => {
    try {
      await updateTelegramChannel(channel.id, { is_active: !channel.is_active });
      onShowToast(
        `${channel.job_category} dispatch ${channel.is_active ? "paused" : "activated"}.`,
      );
      await loadTelegramData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update channel state.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      await softDeleteTelegramChannel(pendingDelete.id);
      onShowToast(`Removed Telegram topic route "${pendingDelete.job_category}".`);
      setPendingDelete(null);
      await loadTelegramData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove Telegram route.");
    } finally {
      setSaving(false);
    }
  };

  const handleRetryDelivery = async (delivery: TelegramDeliveryItem) => {
    setRetryingId(delivery.id);
    setError(null);
    try {
      const updated = await retryTelegramDelivery(delivery.id);
      if (updated.status === "sent") {
        onShowToast(`Dispatched CV delivery #${delivery.id} to ${delivery.job_category}.`);
      } else {
        onShowToast(`Retry finished with status: ${updated.status}.`);
      }
      await loadTelegramData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to retry Telegram delivery.");
    } finally {
      setRetryingId(null);
    }
  };

  const channelColumns: DataTableColumn<TelegramChannelItem>[] = [
    {
      key: "job_category",
      header: "Job Category",
      render: (item) => {
        const isDefault = item.job_category.trim().toUpperCase() === "DEFAULT";
        return (
          <div style={{ display: "grid", gap: 3 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, color: "var(--ink)" }}>
                {isDefault ? "# General (DEFAULT)" : item.job_category}
              </span>
              {isDefault && (
                <span className="pill" style={{ fontSize: 11 }}>
                  Fallback route
                </span>
              )}
            </div>
            {item.description && (
              <span style={{ fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
                {item.description}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "topic_thread_id",
      header: "Telegram Topic",
      render: (item) => (
        <span
          className="pill"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 600,
          }}
        >
          <Hash size={12} strokeWidth={2} />
          {item.topic_thread_id ? `Topic thread #${item.topic_thread_id}` : "# General"}
        </span>
      ),
    },
    {
      key: "chat_id",
      header: "Group Chat ID",
      hidePhone: true,
      render: (item) => (
        <code style={{ fontSize: "var(--fs-xs)", color: "var(--ink-2)" }}>{item.chat_id}</code>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (item) => (
        <span className="pill" style={statusPillStyle(item.is_active ? "sent" : "paused", item.is_active)}>
          {item.is_active ? "Active" : "Paused"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (item) => (
        <div style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => void handleToggleActive(item)}
            title={item.is_active ? "Pause dispatching to this topic" : "Enable dispatching"}
          >
            {item.is_active ? "Pause" : "Activate"}
          </button>
          <button
            type="button"
            className="ibtn"
            onClick={() => openEditDrawer(item)}
            aria-label={`Edit ${item.job_category}`}
            title="Edit route"
          >
            <Pencil size={14} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="ibtn"
            style={{ color: "var(--bad)" }}
            onClick={() => setPendingDelete(item)}
            aria-label={`Delete ${item.job_category}`}
            title="Remove route"
          >
            <Trash2 size={14} strokeWidth={1.8} />
          </button>
        </div>
      ),
    },
  ];

  const deliveryColumns: DataTableColumn<TelegramDeliveryItem>[] = [
    {
      key: "application",
      header: "Application",
      render: (item) => (
        <div style={{ display: "grid", gap: 3 }}>
          <span style={{ fontWeight: 700, color: "var(--ink)" }}>
            Application #{item.application_id}
          </span>
          <span style={{ fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
            Candidate #{item.candidate_id} • Job #{item.job_id}
          </span>
        </div>
      ),
    },
    {
      key: "route",
      header: "Topic Route",
      render: (item) => (
        <div style={{ display: "grid", gap: 3 }}>
          <span style={{ fontWeight: 600, color: "var(--ink)" }}>{item.job_category}</span>
          <code style={{ fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
            {item.chat_id || "No group mapped"}
          </code>
        </div>
      ),
    },
    {
      key: "cv",
      header: "Attachment",
      hidePhone: true,
      render: (item) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--fs-xs)" }}>
          <FileText size={13} strokeWidth={1.8} />
          {item.cv_document_id ? `CV Document #${item.cv_document_id}` : "Summary text only"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Delivery Status",
      render: (item) => (
        <div style={{ display: "grid", gap: 4 }}>
          <span
            className="pill"
            style={{
              ...statusPillStyle(item.status),
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              width: "fit-content",
              textTransform: "capitalize",
            }}
          >
            {item.status === "sent" ? (
              <CheckCircle2 size={12} strokeWidth={2} />
            ) : (
              <AlertCircle size={12} strokeWidth={2} />
            )}
            {item.status}
          </span>
          {item.error_message && (
            <span
              style={{
                fontSize: "var(--fs-xs)",
                color: "var(--bad, #dc2626)",
                maxWidth: 260,
                whiteSpace: "normal",
              }}
            >
              {item.error_message}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "created_at",
      header: "Logged",
      hidePhone: true,
      render: (item) => (
        <span style={{ fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
          {formatTimestamp(item.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (item) =>
        item.status !== "sent" ? (
          <button
            type="button"
            className="btn btn--lime btn--sm"
            disabled={retryingId === item.id}
            onClick={() => void handleRetryDelivery(item)}
          >
            <RotateCcw size={13} strokeWidth={1.8} />
            {retryingId === item.id ? "Sending…" : "Retry"}
          </button>
        ) : item.telegram_message_url ? (
          <a
            href={item.telegram_message_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--sm"
            title="Open CV message inside Telegram"
          >
            <ExternalLink size={13} /> Open in Telegram
          </a>
        ) : (
          <span style={{ fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
            Msg #{item.telegram_message_id || "ok"}
          </span>
        ),
    },
  ];

  if (!isLiveConnected) {
    return (
      <EmptyState
        icon={<Bot size={20} strokeWidth={1.8} />}
        title="Connect to configure Telegram CV routing"
        description="Sign in to create forum topics in your CV_Management supergroup and monitor automatic CV dispatches."
        actions={
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
            Sign in
          </button>
        }
      />
    );
  }

  return (
    <>
      {/* Status & quick-create banner */}
      <section
        className="card"
        style={{
          padding: 16,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          marginBottom: 14,
        }}
      >
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="pill"
              style={statusPillStyle(botConfigured ? "sent" : "pending", botConfigured)}
            >
              <Bot size={13} strokeWidth={1.8} />
              {botConfigured ? "Telegram Bot Connected" : "Bot Token Missing (TELEGRAM_BOT_TOKEN)"}
            </span>
            <span className="pill">
              <Hash size={13} strokeWidth={1.8} />
              {defaultChatId ? `Default Supergroup: ${defaultChatId}` : "Set TELEGRAM_DEFAULT_CHAT_ID or enter Chat ID"}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: "var(--fs-xs)", color: "var(--ink-3)" }}>
            When a candidate applies, First Solutions sends their CV document and application summary straight into the matching Telegram Topic (for example HR or IT), or falls back to # General (DEFAULT).
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => void loadTelegramData()}
            disabled={loading || saving}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} />
            Refresh
          </button>
          {unmappedActiveCount > 0 && (
            <button
              type="button"
              className="btn btn--lime btn--sm"
              onClick={() => void handleSyncCategoryTopics()}
              disabled={saving || loading}
              title="Automatically create Telegram topics for active Job Categories that are not mapped yet"
            >
              <MessageSquarePlus size={14} /> Sync {unmappedActiveCount}{" "}
              {unmappedActiveCount === 1 ? "Category" : "Categories"}
            </button>
          )}
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => openLinkTopicDrawer()}
          >
            <Link2 size={14} /> Link Topic ID
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => openCreateTopicDrawer()}
          >
            <MessageSquarePlus size={14} /> Create Topic in Telegram
          </button>
        </div>
      </section>

      {/* Quick category chips showing which topics are mapped vs unmapped */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          marginBottom: 14,
        }}
      >
        <span style={{ fontSize: "var(--fs-xs)", fontWeight: 600, color: "var(--ink-3)" }}>
          Quick topic setup:
        </span>
        {suggestedCategories.map((label) => {
          const isMapped = mappedCategorySet.has(label.toLowerCase());
          return (
            <button
              key={label}
              type="button"
              className="pill"
              onClick={() =>
                isMapped
                  ? setTopicSearch(label)
                  : label.toUpperCase() === "DEFAULT"
                    ? openLinkTopicDrawer(label)
                    : openCreateTopicDrawer(label)
              }
              style={{
                cursor: "pointer",
                border: isMapped
                  ? "1px solid rgba(132, 204, 22, 0.45)"
                  : "1px dashed var(--line)",
                background: isMapped ? "rgba(190, 242, 100, 0.22)" : "var(--surface)",
                color: "var(--ink)",
                fontWeight: 600,
              }}
              title={isMapped ? `${label} is mapped` : `Create topic for ${label}`}
            >
              {isMapped ? `✓ ${label}` : `+ ${label === "DEFAULT" ? "# General (DEFAULT)" : label}`}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            color: "var(--bad)",
            background: "var(--bad-soft)",
            borderRadius: 12,
            padding: "10px 14px",
            marginBottom: 12,
          }}
        >
          {error}
        </div>
      )}

      <FilterTabs<TelegramPanelTab>
        tone="dark"
        ariaLabel="Telegram configuration sections"
        value={subTab}
        onChange={setSubTab}
        tabs={[
          { value: "topics", label: "Topic Routes", count: channels.length },
          {
            value: "deliveries",
            label: failedDeliveryCount > 0 ? `CV Deliveries (${failedDeliveryCount} failed)` : "CV Deliveries",
            count: deliveries.length,
          },
        ]}
      />

      {subTab === "topics" ? (
        <>
          <FilterToolbar
            searchValue={topicSearch}
            onSearchChange={setTopicSearch}
            searchPlaceholder="Search topic category, thread ID, or chat ID..."
            searchLabel="Search Telegram topic routes"
            pagination={topicPagination}
          />

          <div className="admin-list-table-wrap">
            <DataTable
              columns={channelColumns}
              rows={topicPagination.pagedItems}
              rowKey={(item) => item.id}
              emptyMessage={
                <EmptyState
                  variant="table"
                  icon={<Send size={20} strokeWidth={1.8} />}
                  title={topicSearch ? "No matching Telegram topics" : "No Telegram topics mapped yet"}
                  description="Create topics directly in your CV_Management Telegram group (for example HR and IT) or link # General as your DEFAULT fallback."
                  actions={
                    <>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => openLinkTopicDrawer("DEFAULT")}
                      >
                        <Link2 size={14} /> Link # General Fallback
                      </button>
                      {unmappedActiveCount > 0 ? (
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => void handleSyncCategoryTopics()}
                          disabled={saving}
                        >
                          <MessageSquarePlus size={14} /> Sync {unmappedActiveCount} Active{" "}
                          {unmappedActiveCount === 1 ? "Category" : "Categories"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => openCreateTopicDrawer()}
                        >
                          <MessageSquarePlus size={14} /> Create Topic in Telegram
                        </button>
                      )}
                    </>
                  }
                />
              }
            />
          </div>

          <AdminPagination
            footer
            pagination={topicPagination}
            itemLabel="topic routes"
          />
        </>
      ) : (
        <>
          <FilterToolbar
            searchValue={deliverySearch}
            onSearchChange={setDeliverySearch}
            searchPlaceholder="Search application ID, category, chat ID, or error..."
            searchLabel="Search CV delivery logs"
            pagination={deliveryPagination}
            filters={
              <SearchableSelect
                pill
                autoWidth
                ariaLabel="Filter deliveries by status"
                value={deliveryStatusFilter}
                onChange={setDeliveryStatusFilter}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "sent", label: "Sent" },
                  { value: "failed", label: "Failed" },
                  { value: "pending", label: "Pending" },
                ]}
              />
            }
          />

          <div className="admin-list-table-wrap">
            <DataTable
              columns={deliveryColumns}
              rows={deliveryPagination.pagedItems}
              rowKey={(item) => item.id}
              emptyMessage={
                <EmptyState
                  variant="table"
                  icon={<Send size={20} strokeWidth={1.8} />}
                  title={
                    deliverySearch || deliveryStatusFilter !== "all"
                      ? "No CV deliveries match these filters"
                      : "No CV dispatches recorded yet"
                  }
                  description="When a candidate applies for a job, First Solutions automatically records and dispatches their CV to the mapped Telegram topic here."
                />
              }
            />
          </div>

          <AdminPagination
            footer
            pagination={deliveryPagination}
            itemLabel="CV deliveries"
          />
        </>
      )}

      {drawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Telegram topic route"
        >
          <div className="scrim" onClick={() => !saving && setDrawerOpen(false)} />
          <aside className="drawer">
            <div className="drawer__head">
              <div>
                <h2>
                  {drawerMode === "create-topic"
                    ? "Create Topic in Telegram"
                    : drawerMode === "edit-topic"
                      ? "Edit Topic Route"
                      : "Link Existing Telegram Topic"}
                </h2>
                <p>
                  {drawerMode === "create-topic"
                    ? "Calls Telegram Bot API createForumTopic and saves its thread ID automatically."
                    : "Map a job category (or DEFAULT for # General) to a Telegram supergroup topic."}
                </p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                onClick={() => !saving && setDrawerOpen(false)}
                aria-label="Close Telegram drawer"
              >
                <X size={16} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveTopicDrawer}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                <label className="field">
                  <span>Job Category / Keyword *</span>
                  <input
                    className="input"
                    required
                    autoFocus
                    value={jobCategoryInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setJobCategoryInput(val);
                      if (drawerMode === "create-topic" && !topicNameInput) {
                        setTopicNameInput(val);
                      }
                    }}
                    placeholder="e.g. HR, IT, Finance, or DEFAULT"
                  />
                </label>

                {drawerMode === "create-topic" && (
                  <label className="field">
                    <span>Telegram Topic Title</span>
                    <input
                      className="input"
                      value={topicNameInput}
                      onChange={(e) => setTopicNameInput(e.target.value)}
                      placeholder="Defaults to Job Category (e.g. HR)"
                    />
                  </label>
                )}

                <label className="field">
                  <span>Telegram Supergroup Chat ID *</span>
                  <input
                    className="input"
                    required={drawerMode !== "create-topic" || !defaultChatId}
                    value={chatIdInput}
                    onChange={(e) => setChatIdInput(e.target.value)}
                    placeholder={defaultChatId || "-1001234567890"}
                  />
                </label>

                {drawerMode !== "create-topic" && (
                  <label className="field">
                    <span>Topic Thread ID (leave blank for # General)</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={topicThreadIdInput}
                      onChange={(e) => setTopicThreadIdInput(e.target.value)}
                      placeholder="e.g. 14 (blank sends to # General)"
                    />
                  </label>
                )}

                <label className="field">
                  <span>Notes / Description</span>
                  <input
                    className="input"
                    value={descriptionInput}
                    onChange={(e) => setDescriptionInput(e.target.value)}
                    placeholder="Optional description for staff"
                  />
                </label>

                {drawerMode !== "create-topic" && (
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: "var(--fs-sm)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <SelectCheckbox
                      checked={isActiveInput}
                      onChange={() => setIsActiveInput((current) => !current)}
                      ariaLabel="Active Telegram route"
                    />
                    <span>Active (auto-send CVs when candidates apply)</span>
                  </label>
                )}
              </section>

              {formError && (
                <div
                  role="alert"
                  style={{
                    color: "var(--bad)",
                    background: "var(--bad-soft)",
                    borderRadius: 12,
                    padding: "10px 14px",
                  }}
                >
                  {formError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setDrawerOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving
                    ? "Saving…"
                    : drawerMode === "create-topic"
                      ? "Create Topic & Save"
                      : drawerMode === "edit-topic"
                        ? "Save Changes"
                        : "Save Topic Link"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={`Remove Telegram topic "${pendingDelete?.job_category || ""}"?`}
        description="Future applications in this category will fall back to # General (DEFAULT) until you remap or create a topic again."
        confirmLabel="Remove Route"
        tone="danger"
        icon="alert"
        loading={saving}
        onCancel={() => !saving && setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
}
