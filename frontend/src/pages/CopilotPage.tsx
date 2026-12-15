import React, { useState } from "react";
import { AdStudioPage } from "./AdStudioPage";
import { AssistantPage } from "./AssistantPage";
import { OptimizationPage } from "./OptimizationPage";

export const CopilotPage: React.FC = () => {
  const [tab, setTab] = useState<"chat" | "creative" | "optimize">("chat");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">AI Marketing Copilot</h1>
          <p className="text-sm text-slate-500">
            Data-grounded chat assistant, creative studio, and human-approved optimization engine.
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-slate-700 dark:bg-slate-900">
          {[
            { id: "chat", label: "Copilot Chat" },
            { id: "creative", label: "Ad Copy Studio" },
            { id: "optimize", label: "Optimization Rules" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-md px-3 py-1.5 font-semibold transition ${
                tab === t.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "chat" && <AssistantPage />}
      {tab === "creative" && <AdStudioPage />}
      {tab === "optimize" && <OptimizationPage />}
    </div>
  );
};
