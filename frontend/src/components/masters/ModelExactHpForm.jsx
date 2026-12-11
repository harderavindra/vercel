import React, { useState } from "react";
import Button from "../common/Button";
import { MODEL_HP_MIN, MODEL_HP_MAX } from "../../utils/campaignV2Flow";

const HP_VALUES = Array.from({ length: MODEL_HP_MAX - MODEL_HP_MIN + 1 }, (_, i) => MODEL_HP_MIN + i);

// The model's exact HP (15–75), optional. New offers show it next to the model name and in Excel.
const ModelExactHpForm = ({ modelName, current, busy, onSave }) => {
  const [hp, setHp] = useState(current ? String(current) : "");
  const changed = hp !== (current ? String(current) : "");

  return (
    <div className="flex flex-col gap-3">
      <span>HP of <strong>{modelName}</strong></span>
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="border rounded-md border-gray-400 px-3 py-2 bg-white focus:border-blue-300 focus:outline-0"
          value={hp}
          onChange={(e) => setHp(e.target.value)}
          aria-label={`HP of ${modelName}`}
        >
          <option value="">Not set</option>
          {HP_VALUES.map((v) => <option key={v} value={v}>{v} HP</option>)}
        </select>
        <Button width="auto" disabled={busy || !changed} onClick={() => onSave(hp ? Number(hp) : null)}>Save HP</Button>
      </div>
    </div>
  );
};

export default ModelExactHpForm;
