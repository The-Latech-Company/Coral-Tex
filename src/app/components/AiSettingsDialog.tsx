"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  ExternalLink,
  X,
  RotateCw,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import CoralLogo from "./CoralLogo";
import {
  AiProvider,
  AiSettings,
  getAiSettings,
  saveAiSettings,
  PROVIDER_MODELS,
  executeAiCompletion,
} from "@/lib/ai";

interface AiSettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (settings: AiSettings) => void;
}

export default function AiSettingsDialog({
  isOpen,
  onClose,
  onSaved,
}: AiSettingsDialogProps) {
  const [settings, setSettings] = useState<AiSettings>(getAiSettings());
  const [showKey, setShowKey] = useState(false);
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [testMessage, setTestMessage] = useState<string>("");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsModelDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSettings(getAiSettings());
      setTestStatus("idle");
      setTestMessage("");
      setSavedSuccess(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const currentProvider = settings.provider;
  const models = PROVIDER_MODELS[currentProvider] || [];

  const handleProviderChange = (provider: AiProvider) => {
    setSettings((prev) => ({
      ...prev,
      provider,
    }));
    setTestStatus("idle");
    setTestMessage("");
  };

  const handleKeyChange = (key: string) => {
    setSettings((prev) => {
      switch (prev.provider) {
        case "gemini":
          return { ...prev, geminiKey: key };
        case "openrouter":
          return { ...prev, openrouterKey: key };
        case "openai":
          return { ...prev, openaiKey: key };
      }
    });
    setTestStatus("idle");
  };

  const handleModelChange = (model: string) => {
    setSettings((prev) => {
      switch (prev.provider) {
        case "gemini":
          return { ...prev, geminiModel: model };
        case "openrouter":
          return { ...prev, openrouterModel: model };
        case "openai":
          return { ...prev, openaiModel: model };
      }
    });
    setTestStatus("idle");
  };

  const getCurrentKey = () => {
    switch (settings.provider) {
      case "gemini":
        return settings.geminiKey;
      case "openrouter":
        return settings.openrouterKey;
      case "openai":
        return settings.openaiKey;
    }
  };

  const getCurrentModel = () => {
    switch (settings.provider) {
      case "gemini":
        return settings.geminiModel || "gemini-2.0-flash";
      case "openrouter":
        return settings.openrouterModel || "google/gemini-2.0-flash-001";
      case "openai":
        return settings.openaiModel || "gpt-4o-mini";
    }
  };

  const handleSave = () => {
    const updated = saveAiSettings(settings);
    setSavedSuccess(true);
    if (onSaved) onSaved(updated);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  const handleTestKey = async () => {
    const key = getCurrentKey().trim();
    if (!key) {
      setTestStatus("error");
      setTestMessage("Please enter an API key first.");
      return;
    }

    setTestStatus("testing");
    setTestMessage("Testing API connection...");

    try {
      const testRes = await executeAiCompletion({
        userPrompt: "Respond with the word: connected",
        settings: settings,
      });

      if (testRes) {
        setTestStatus("success");
        setTestMessage("API Key verified & connected successfully!");
      }
    } catch (err: unknown) {
      setTestStatus("error");
      const msg = err instanceof Error ? err.message : String(err);
      setTestMessage(msg);
    }
  };

  const getHelpLink = () => {
    switch (settings.provider) {
      case "gemini":
        return {
          url: "https://aistudio.google.com/app/apikey",
          label: "Get a free Google Gemini API Key from Google AI Studio",
        };
      case "openrouter":
        return {
          url: "https://openrouter.ai/keys",
          label: "Get an OpenRouter API Key from openrouter.ai/keys",
        };
      case "openai":
        return {
          url: "https://platform.openai.com/api-keys",
          label: "Get an OpenAI API Key from platform.openai.com",
        };
    }
  };

  const help = getHelpLink();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        style={{
          width: "500px",
          maxWidth: "94vw",
          backgroundColor: "#181818",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          borderRadius: "24px",
          padding: "24px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.85)",
          userSelect: "text",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "9999px",
                backgroundColor: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <CoralLogo className="w-4 h-4 object-contain opacity-90" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>
                AI Assistant
              </h3>
              <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#a1a1aa" }}>
                Select provider and enter your API key
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "9999px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "transparent",
              border: "none",
              color: "#a1a1aa",
              cursor: "pointer",
            }}
            className="hover:bg-white/10 hover:text-white transition-colors"
          >
            <X style={{ width: "16px", height: "16px" }} />
          </button>
        </div>

        {/* Provider Tabs */}
        <div style={{ marginBottom: "16px" }}>
          <label style={{ display: "block", fontSize: "12px", fontWeight: 500, color: "#a1a1aa", marginBottom: "8px" }}>
            Provider
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
            {(
              [
                { id: "gemini", label: "Google Gemini", badge: "Free Tier" },
                { id: "openrouter", label: "OpenRouter", badge: "Multi-Model" },
                { id: "openai", label: "OpenAI", badge: "GPT-4o" },
              ] as const
            ).map((p) => {
              const isSelected = settings.provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProviderChange(p.id)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "10px 8px",
                    borderRadius: "12px",
                    backgroundColor: isSelected ? "#303030" : "#222222",
                    border: isSelected
                      ? "1px solid rgba(255, 255, 255, 0.25)"
                      : "1px solid rgba(255, 255, 255, 0.06)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:bg-[#282828]"
                >
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: isSelected ? 600 : 500,
                      color: isSelected ? "#ffffff" : "#d4d4d8",
                    }}
                  >
                    {p.label}
                  </span>
                  <span
                    style={{
                      fontSize: "10px",
                      color: isSelected ? "#d4d4d8" : "#71717a",
                      marginTop: "2px",
                    }}
                  >
                    {p.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Model Dropdown */}
        <div style={{ marginBottom: "16px", position: "relative" }} ref={dropdownRef}>
          <label style={{ display: "block", fontSize: "12px", fontWeight: 500, color: "#a1a1aa", marginBottom: "6px" }}>
            Model
          </label>
          <button
            type="button"
            onClick={() => setIsModelDropdownOpen(!isModelDropdownOpen)}
            style={{
              width: "100%",
              backgroundColor: "#202020",
              border: isModelDropdownOpen ? "1px solid rgba(255, 255, 255, 0.25)" : "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "12px",
              padding: "10px 14px",
              color: "#f4f4f5",
              fontSize: "12.5px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            className="hover:bg-[#252525]"
          >
            <span style={{ fontWeight: 500, color: "#ffffff" }}>
              {models.find((m) => m.id === getCurrentModel())?.name || getCurrentModel()}
            </span>
            <ChevronDown
              style={{
                width: "15px",
                height: "15px",
                color: "#a1a1aa",
                transform: isModelDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.2s ease",
              }}
            />
          </button>

          {/* Floating Dropdown Menu */}
          {isModelDropdownOpen && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: 0,
                right: 0,
                zIndex: 30,
                backgroundColor: "#1e1e1e",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                borderRadius: "12px",
                padding: "4px",
                boxShadow: "0 16px 36px rgba(0, 0, 0, 0.75)",
              }}
            >
              {models.map((m) => {
                const isSelected = m.id === getCurrentModel();
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      handleModelChange(m.id);
                      setIsModelDropdownOpen(false);
                    }}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      backgroundColor: isSelected ? "rgba(255, 255, 255, 0.08)" : "transparent",
                      border: "none",
                      color: isSelected ? "#ffffff" : "#d4d4d8",
                      fontSize: "12px",
                      textAlign: "left",
                      cursor: "pointer",
                      transition: "background-color 0.1s ease",
                    }}
                    className="hover:bg-white/10"
                  >
                    <span style={{ fontWeight: isSelected ? 600 : 400 }}>{m.name}</span>
                    {isSelected && <Check style={{ width: "14px", height: "14px", color: "#ffffff" }} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* API Key Input */}
        <div style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#a1a1aa" }}>
              API Key ({settings.provider.toUpperCase()})
            </label>
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
                color: "#a1a1aa",
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
              className="hover:text-white"
            >
              {showKey ? <EyeOff style={{ width: "12px", height: "12px" }} /> : <Eye style={{ width: "12px", height: "12px" }} />}
              <span>{showKey ? "Hide" : "Show"}</span>
            </button>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#202020",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "10px",
              padding: "0 12px",
            }}
          >
            <input
              type={showKey ? "text" : "password"}
              value={getCurrentKey()}
              onChange={(e) => handleKeyChange(e.target.value)}
              placeholder={
                settings.provider === "gemini"
                  ? "AIzaSy..."
                  : settings.provider === "openrouter"
                  ? "sk-or-v1-..."
                  : "sk-..."
              }
              style={{
                width: "100%",
                height: "38px",
                backgroundColor: "transparent",
                border: "none",
                color: "#ffffff",
                fontSize: "12.5px",
                outline: "none",
                fontFamily: "monospace",
              }}
            />
          </div>

          {/* Help link */}
          <div style={{ marginTop: "6px" }}>
            <a
              href={help.url}
              target="_blank"
              rel="noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
                color: "#93c5fd",
                textDecoration: "none",
              }}
              className="hover:underline"
            >
              <span>{help.label}</span>
              <ExternalLink style={{ width: "10px", height: "10px" }} />
            </a>
          </div>
        </div>

        {/* Test status banner */}
        {testStatus !== "idle" && (
          <div
            style={{
              marginBottom: "16px",
              padding: "10px 12px",
              borderRadius: "10px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "12px",
              backgroundColor:
                testStatus === "testing"
                  ? "rgba(255, 255, 255, 0.06)"
                  : testStatus === "success"
                  ? "rgba(34, 197, 94, 0.15)"
                  : "rgba(239, 68, 68, 0.15)",
              border:
                testStatus === "testing"
                  ? "1px solid rgba(255, 255, 255, 0.12)"
                  : testStatus === "success"
                  ? "1px solid rgba(34, 197, 94, 0.3)"
                  : "1px solid rgba(239, 68, 68, 0.3)",
              color:
                testStatus === "testing"
                  ? "#d4d4d8"
                  : testStatus === "success"
                  ? "#4ade80"
                  : "#fca5a5",
            }}
          >
            {testStatus === "testing" && <RotateCw className="w-3.5 h-3.5 animate-spin shrink-0 text-zinc-400" />}
            {testStatus === "success" && <Check className="w-3.5 h-3.5 shrink-0" />}
            {testStatus === "error" && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span style={{ wordBreak: "break-word" }}>{testMessage}</span>
          </div>
        )}

        {/* Modal Actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: "18px",
            paddingTop: "14px",
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <button
            type="button"
            onClick={handleTestKey}
            disabled={testStatus === "testing"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 14px",
              borderRadius: "9999px",
              fontSize: "12px",
              fontWeight: 500,
              color: "#d4d4d8",
              backgroundColor: "#262626",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              cursor: testStatus === "testing" ? "not-allowed" : "pointer",
            }}
            className="hover:bg-white/10"
          >
            {testStatus === "testing" ? (
              <RotateCw className="w-3 h-3 animate-spin text-zinc-400" />
            ) : (
              <SlidersHorizontal className="w-3 h-3 text-zinc-400" />
            )}
            <span>Test Key</span>
          </button>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "7px 18px",
                borderRadius: "9999px",
                fontSize: "12px",
                fontWeight: 500,
                color: "#a1a1aa",
                backgroundColor: "transparent",
                border: "none",
                cursor: "pointer",
              }}
              className="hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              style={{
                padding: "7px 22px",
                borderRadius: "9999px",
                fontSize: "12px",
                fontWeight: 600,
                color: savedSuccess ? "#ffffff" : "#000000",
                backgroundColor: savedSuccess ? "#16a34a" : "#ffffff",
                border: "none",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:opacity-90"
            >
              {savedSuccess ? "Saved!" : "Save Settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
