/**
 * Custom KPI cards (#7838 Slice 2).
 *
 * Why custom: buying power / day P&L compose values from the broker
 * door into headline cards — presentation beyond any one operation
 * schema, so generation cannot produce them. Values arrive as props
 * from the page's door reads; null renders not-reported, never zero.
 */
import React from "react";
import { Card, makeStyles, Text, tokens } from "../../../../seam";

const useStyles = makeStyles({
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: tokens.spacingHorizontalL,
  },
});

export interface KpiCardData {
  label: string;
  value: string;
  detail: string;
}

export function KpiCards({ cards }: { cards: ReadonlyArray<KpiCardData> }) {
  const styles = useStyles();
  return (
    <section data-section-id="equityhub.kpi-cards" data-section-kind="custom">
      <div className={styles.grid}>
        {cards.map((card) => (
          <Card key={card.label}>
            <Text size={200}>{card.label}</Text>
            <Text size={600} weight="semibold" block>
              {card.value}
            </Text>
            <Text size={200}>{card.detail}</Text>
          </Card>
        ))}
      </div>
    </section>
  );
}
