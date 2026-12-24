import { todayIn, type PlainDate } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useAccount } from "../../../data/account";
import {
  changeAdminPassword,
  loadOverview,
  lockAdmin,
  type FullOverview,
  type Hour,
  type Landing,
  type LandingEvent,
} from "../../../data/admin";
import { explain } from "../../../data/errors";
import { useNews } from "../../../data/meta";
import { BUILD } from "../../../data/report";
import { AdminHeading, AdminPage, Facts, Section, Table } from "../../../ui/admin";
import { BarGraph, ShareBars, type Bar } from "../../../ui/bar-graph";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { dayColumn, monthDay, shortDate } from "../../../ui/dates";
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
  overview: FullOverview;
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

      <LandingPage landing={overview.landing} hours={overview.hours} zone={zone} today={today} />

      <Section title="New people">
        <HourGraph
          label="New accounts"
          hours={overview.hours}
          zone={zone}
          value={(h) => h.new_accounts}
          words={() => "joined"}
        />
      </Section>

      <Section title="Retained from the day before">
        <BarGraph
          label="People retained from the day before, last 14 days"
          bars={overview.days
            .map(({ date, retained, people_before: before }) => ({
              key: date,
              value: retained,
              tick: dayColumn(date).day,
              words: `${before > 0 ? `of ${String(before)} ` : ""}retained ${dayWords(date)}`,
            }))
            .reverse()}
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

/** A count for each of the last 24 hours, in the time zone of whoever is looking. */
function HourGraph({
  label,
  hours,
  zone,
  value,
  words,
}: {
  label: string;
  hours: Hour[];
  zone: string;
  value: (hour: Hour) => number;
  /** What the counted people did, such as "joined", for one hour or for all of them. */
  words: (hours: Hour[]) => string;
}) {
  const at = (hour: Hour) => new Date(hour.at);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options });
  // Some time zones are half an hour off, so their hours don't start at :00.
  const offHour = hours.some((h) => format({ minute: "numeric" }).format(at(h)) !== "0");
  const clock = format({ hour: "numeric", ...(offHour ? { minute: "2-digit" } : {}) });
  const hourOf = format({ hour: "numeric", hourCycle: "h23" });
  const today = todayIn(zone);
  const last = hours.at(-1);
  const when = (hour: Hour) => {
    const from = clock.format(at(hour));
    if (hour === last) return `since ${from}`;
    const to = clock.format(new Date(at(hour).getTime() + 3_600_000));
    const day = todayIn(zone, at(hour)) === today ? "today" : "yesterday";
    return `from ${from} to ${to} ${day}`;
  };
  const bars: Bar[] = hours.map((hour) => ({
    key: hour.at,
    value: value(hour),
    words: `${words([hour])} ${when(hour)}`,
    ...(Number(hourOf.format(at(hour))) % 6 === 0 ? { tick: clock.format(at(hour)) } : {}),
  }));
  const total = bars.reduce((sum, bar) => sum + bar.value, 0);
  const said = bars.filter((bar) => bar.value > 0).map((bar) => `${bar.value} ${bar.words}`);
  return (
    <BarGraph
      label={`${label} each hour, last 24 hours: ${said.join(", ") || "none"}`}
      bars={bars}
      whole={{ value: total, words: `${words(hours)} in the last 24 hours` }}
    />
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
  hours,
  zone,
  today,
}: {
  landing: Landing;
  hours: Hour[];
  zone: string;
  today: PlainDate;
}) {
  const total = (event: LandingEvent) =>
    landing.reduce((sum, d) => sum + (d.counts[event] ?? 0), 0);
  const visits = total("visit");
  const bars = (events: [LandingEvent, string][]) =>
    events.map(([event, name]) => ({ name, value: total(event) }));
  return (
    <>
      <Section title="Landing page visits">
        <HourGraph
          label="Landing page visits"
          hours={hours}
          zone={zone}
          value={(h) => h.visits}
          words={() => "visited"}
        />
      </Section>

      <Section title="Pressed Start reviewing or Sign in">
        <HourGraph
          label="Visits that pressed Start reviewing or Sign in"
          hours={hours}
          zone={zone}
          value={(h) => h.starts}
          words={(counted) => {
            const of = counted.reduce((sum, h) => sum + h.visits, 0);
            return of > 0 ? `of ${String(of)} pressed` : "pressed";
          }}
        />
      </Section>

      <Section title="How far down the landing page, last 14 days">
        <ShareBars bars={bars(PARTS)} whole={visits} />
      </Section>

      <Section title="Pressed on the landing page, last 14 days">
        <ShareBars bars={bars(PRESSES)} whole={visits} />
        <Text variant="small" muted>
          Visits, and their share of all visits. Each counts once a visit. Someone who comes back is
          a new visit, and people already signed in aren’t counted.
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
