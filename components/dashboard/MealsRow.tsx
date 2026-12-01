"use client";

import React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LEDGER_ROW, MetricLine, PlainValue } from "@/components/dashboard/FuelLedger";
import { AddMealButton } from "@/components/nutrition/AddMealButton";

/**
 * The Meals row of the Today ledger: how many meals are logged (opens Eat) and
 * "Log meal", which opens the meal sheet by hand. The list itself lives in Eat.
 */
export function MealsRow({ mealCount, todayStr }: { mealCount: number; todayStr: string }) {
  return (
    <div className={LEDGER_ROW}>
      <Link
        href="/nutrition"
        className="-my-1.5 -ms-4 flex min-h-13 min-w-0 flex-1 items-center self-stretch ps-4 pe-1 transition-colors hover:bg-elevated/60"
      >
        <span className="min-w-0 flex-1">
          <MetricLine label="Meals" value={mealCount > 0 ? <PlainValue value={mealCount} unit="logged" /> : null} />
        </span>
      </Link>
      <AddMealButton dateString={todayStr}>
        {(open) => (
          <Button
            variant="secondary"
            size="comfy"
            className="px-3"
            startContent={<Plus className="h-4 w-4" />}
            aria-haspopup="dialog"
            onClick={open}
          >
            Log meal
          </Button>
        )}
      </AddMealButton>
    </div>
  );
}

export default MealsRow;
