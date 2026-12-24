import { todayIn, type PlainDate } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useAccount } from "../../../data/account";
import {
  changeAdminPassword,
  loadOverview,
  lockAdmin,
  type Landing,
  type LandingEvent,
  type Overview,
} from "../../../data/admin";
import { explain } from "../../../data/errors";
import { useNews } from "../../../data/meta";
import { BUILD } from "../../../data/report";
import { AdminHeading, AdminPage, Facts, Section, Table } from "../../../ui/admin";
import { BarGraph, ShareBars } from "../../../ui/bar-graph";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { monthDay, shortDate } from "../../../ui/dates";
import { MetaPages } from "../../../ui/meta-pages";

/**
 * Observability, the second page of Meta for admin accounts. Anyone else needs to know the address
 * and the password.
 */
export default function Admin() {
  const { admin } = useNews();
  return (
    <AdminPage title={admin ? "Meta" : "Admin"} under={<MetaPages />} load={loadOverview}>
      {(overview, at, reload) => <Contents overview={overview} at={at} reload={reload} />}
    </AdminPage>
  );
}

function Contents({
  overview,
  at,
  reload,
}: {
  overview: Overview & { landing: Landing };
  at: Date;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const { timeZone } = useAccount();
  const { admin } = useNews();
  const { busy, problem, run } = useTask(explain);
  const zone = timeZone ?? "UTC";
  const today = todayIn(zone);
  const time = (value: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }).format(value);
  const graph = (value: (day: Overview["days"][number]) => number) =>
    overview.days.map((d) => ({ date: d.date, value: value(d) })).reverse();
  const dayWords = (date: PlainDate) => (date === today ? "today" : `on ${shortDate(date, today)}`);
  return (
    <Stack gap={32}>
      <Stack>
        <AdminHeading
          title={admin ? "Meta" : "Admin"}
          under={<MetaPages />}
          at={at}
          zone={zone}
          reload={reload}
        />
        <Problem message={problem} />
        {overview.initial_password ? (
          <Notice>
            <Text>You’re using the initial password. You can change it below.</Text>
          </Notice>
        ) : null}
      </Stack>

      <Section title="People">
        <Facts
          facts={[
            ["Accounts", String(overview.accounts)],
            ["Finished setting up", String(overview.set_up)],
            ["Reviewed in the last 7 days", String(overview.reviewed_this_week)],
          ]}
        />
        <Button
          label="View accounts"
          onPress={() => {
            router.push("/admin/accounts");
          }}
        />
      </Section>

      <LandingPage landing={overview.landing} today={today} dayWords={dayWords} />

      <Section title="New people">
        <BarGraph
          label="New accounts each day, last 14 days"
          bars={graph((d) => d.new_accounts)}
          today={today}
          describe={(date) => `joined ${dayWords(date)}`}
        />
      </Section>

      <Section title="Retained from the day before">
        <BarGraph
          label="People retained from the day before, last 14 days"
          bars={graph((d) => d.retained)}
          today={today}
          describe={(date) => {
            const before = overview.days.find((d) => d.date === date)?.people_before ?? 0;
            return `${before > 0 ? `of ${String(before)} ` : ""}retained ${dayWords(date)}`;
          }}
        />
        <Text variant="small" muted>
          Someone is retained when they save a review on a day and also did the day before. Today’s
          number can still grow.
        </Text>
      </Section>

      <Section title="Last 14 days">
        <Table
          label="Last 14 days"
          columns={["Day", "People joined", "People saving", "People retained", "Statuses saved"]}
          rows={overview.days.map((d) => ({
            key: d.date,
            cells: [monthDay(d.date, today), d.new_accounts, d.people, d.retained, d.assessments],
            quiet: d.new_accounts + d.assessments === 0,
          }))}
        />
      </Section>

      <Section title="Errors in the last 14 days">
        {overview.errors.length === 0 ? (
          <Text>None reported.</Text>
        ) : (
          <Table
            label="Errors in the last 14 days"
            columns={["Error", "Screen", "Last seen", "Times"]}
            rows={overview.errors.map((e) => ({
              key: `${e.code} ${e.place} ${e.build}`,
              cells: [
                e.code,
                e.place,
                `${time(new Date(e.last_at), {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}, version ${e.build}`,
                e.count,
              ],
            }))}
          />
        )}
        <Text variant="small" muted>
          Failed sign-ins and lost connections can’t be reported here. Look for failed sign-ins in
          Supabase, under Logs, then Auth.
        </Text>
      </Section>

      <Section title="System">
        <Facts
          facts={[
            ["App version", BUILD],
            ["Database size", `${(overview.database_bytes / 1024 / 1024).toFixed(1)} MB`],
          ]}
        />
      </Section>

      <Section title="Access">
        <ChangePassword onChanged={reload} />
        {admin ? null : (
          <Button
            label="Lock this page"
            disabled={busy}
            onPress={() => {
              run(async () => {
                await lockAdmin();
                await reload();
              });
            }}
          />
        )}
      </Section>
    </Stack>
  );
}

const PARTS: [LandingEvent, string][] = [
  ["choose", "Choose your precepts"],
  ["record", "Record each day"],
  ["week", "Review your week"],
  ["month", "Or your whole month"],
  ["questions", "Questions"],
  ["end", "Start with today, the end"],
];
const PRESSES: [LandingEvent, string][] = [
  ["start_top", "Start reviewing, at the top"],
  ["start_end", "Start reviewing, at the end"],
  ["sign_in", "Sign in"],
  ["source_top", "Open source, at the top"],
  ["source_end", "Open source, at the end"],
  ["demo", "Anything in the example"],
];

function LandingPage({
  landing,
  today,
  dayWords,
}: {
  landing: Landing;
  today: PlainDate;
  dayWords: (date: PlainDate) => string;
}) {
  const daily = (event: LandingEvent) =>
    landing.map((d) => ({ date: d.date, value: d.counts[event] ?? 0 })).reverse();
  const total = (event: LandingEvent) => daily(event).reduce((sum, d) => sum + d.value, 0);
  const visits = total("visit");
  const bars = (events: [LandingEvent, string][]) =>
    events.map(([event, name]) => ({ name, value: total(event) }));
  return (
    <>
      <Section title="Landing page visits">
        <BarGraph
          label="Landing page visits each day, last 14 days"
          bars={daily("visit")}
          today={today}
          describe={(date) => `visited ${dayWords(date)}`}
        />
      </Section>

      <Section title="Pressed Start reviewing or Sign in">
        <BarGraph
          label="Visits that pressed Start reviewing or Sign in each day, last 14 days"
          bars={daily("start")}
          today={today}
          describe={(date) => {
            const of = landing.find((d) => d.date === date)?.counts.visit ?? 0;
            return `${of > 0 ? `of ${String(of)} ` : ""}pressed ${dayWords(date)}`;
          }}
        />
      </Section>

      <Section title="How far down the landing page">
        <ShareBars bars={bars(PARTS)} whole={visits} />
      </Section>

      <Section title="What was pressed on the landing page">
        <ShareBars bars={bars(PRESSES)} whole={visits} />
        <Text variant="small" muted>
          Visits in the last 14 days, and their share of all visits. Each counts once a visit.
          Someone who comes back is a new visit, and people already signed in aren’t counted.
        </Text>
      </Section>

      <Section title="Landing page, last 14 days">
        <Table
          label="Landing page, last 14 days"
          columns={["Day", "Visits", "Reached the end", "Pressed start"]}
          rows={landing.map(({ date, counts }) => ({
            key: date,
            cells: [monthDay(date, today), counts.visit ?? 0, counts.end ?? 0, counts.start ?? 0],
            quiet: !counts.visit,
          }))}
        />
      </Section>
    </>
  );
}

function ChangePassword({ onChanged }: { onChanged: () => Promise<void> }) {
  const { busy, problem, run } = useTask(explain);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  if (!open)
    return (
      <>
        {done ? (
          <Notice>
            <Text>Password changed. Anywhere else this page was open is now locked.</Text>
          </Notice>
        ) : null}
        <Button
          label="Change password"
          onPress={() => {
            setDone(false);
            setOpen(true);
          }}
        />
      </>
    );
  const close = () => {
    setCurrent("");
    setNext("");
    setOpen(false);
  };
  return (
    <>
      <Problem message={problem} />
      <Field
        label="Current password"
        secureTextEntry
        autoComplete="current-password"
        value={current}
        onChangeText={setCurrent}
      />
      <Field
        label="New password"
        secureTextEntry
        autoComplete="new-password"
        value={next}
        onChangeText={setNext}
      />
      <Button
        kind="primary"
        label={busy ? "Saving…" : "Save new password"}
        disabled={busy || !current || !next}
        onPress={() => {
          run(async () => {
            await changeAdminPassword(current, next);
            close();
            setDone(true);
            await onChanged();
          });
        }}
      />
      <Button label="Cancel" disabled={busy} onPress={close} />
    </>
  );
}
