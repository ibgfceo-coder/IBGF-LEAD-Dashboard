"use client";

import type { FormEvent } from "react";
import { REPORTING_TIMEZONE, type DatePreset } from "@/lib/constants";
import { compareDateStrings, isValidExactDateString } from "@/lib/timezone";

interface DateRangeBarProps {
  activePreset: DatePreset;
  activeStartDate: string;
  activeEndDate: string;
  draftStartDate: string;
  draftEndDate: string;
  customModeSelected: boolean;
  validationError: string | null;
  onSelectPreset: (preset: DatePreset) => void;
  onChangeDraftStart: (val: string) => void;
  onChangeDraftEnd: (val: string) => void;
  onApplyCustomRange: (startDate: string, endDate: string) => void;
  onValidationError: (msg: string | null) => void;
}

export function DateRangeBar({
  activePreset,
  activeStartDate,
  activeEndDate,
  draftStartDate,
  draftEndDate,
  customModeSelected,
  validationError,
  onSelectPreset,
  onChangeDraftStart,
  onChangeDraftEnd,
  onApplyCustomRange,
  onValidationError,
}: DateRangeBarProps) {
  const handleCustomSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const start = draftStartDate.trim();
    const end = draftEndDate.trim();

    if (!start || !end) {
      onValidationError("Select both a start date and an end date to apply.");
      return;
    }

    if (!isValidExactDateString(start) || !isValidExactDateString(end)) {
      onValidationError("Enter valid YYYY-MM-DD calendar dates.");
      return;
    }

    if (compareDateStrings(start, end) > 0) {
      onValidationError("Start date must be on or before end date.");
      return;
    }

    onValidationError(null);
    onApplyCustomRange(start, end);
  };

  return (
    <section
      className="panel"
      aria-labelledby="date-period-heading"
      data-testid="date-range-bar"
    >
      <div className="date-bar">
        <div className="date-presets-group">
          <span id="date-period-heading" className="control-label">
            Enquiry date period
          </span>
          <div className="preset-segmented" role="group" aria-label="Date presets">
            <button
              type="button"
              className="preset-btn"
              aria-pressed={!customModeSelected && activePreset === "today"}
              onClick={() => onSelectPreset("today")}
            >
              Today
            </button>
            <button
              type="button"
              className="preset-btn"
              aria-pressed={!customModeSelected && activePreset === "7days"}
              onClick={() => onSelectPreset("7days")}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className="preset-btn"
              aria-pressed={customModeSelected || activePreset === "custom"}
              onClick={() => onSelectPreset("custom")}
            >
              Custom Range
            </button>
          </div>
        </div>

        {customModeSelected ? (
          <form
            className="custom-date-form"
            onSubmit={handleCustomSubmit}
            noValidate
            aria-label="Custom date range"
          >
            <div className="date-field">
              <label htmlFor="custom-start-date" className="control-label">
                Start date
              </label>
              <input
                id="custom-start-date"
                name="startDate"
                type="date"
                className="input"
                value={draftStartDate}
                onChange={(e) => {
                  onChangeDraftStart(e.target.value);
                  onValidationError(null);
                }}
                required
              />
            </div>

            <div className="date-field">
              <label htmlFor="custom-end-date" className="control-label">
                End date
              </label>
              <input
                id="custom-end-date"
                name="endDate"
                type="date"
                className="input"
                value={draftEndDate}
                onChange={(e) => {
                  onChangeDraftEnd(e.target.value);
                  onValidationError(null);
                }}
                required
              />
            </div>

            <button type="submit" className="btn btn-accent">
              Apply
            </button>
          </form>
        ) : null}

        <div className="date-meta">
          <span className="tz-pill">Timezone: {REPORTING_TIMEZONE}</span>
          {activeStartDate && activeEndDate ? (
            <span>
              Active window: <strong>{activeStartDate}</strong> to{" "}
              <strong>{activeEndDate}</strong>
            </span>
          ) : null}
        </div>

        {validationError ? (
          <p className="inline-error" role="alert">
            {validationError}
          </p>
        ) : null}
      </div>
    </section>
  );
}
