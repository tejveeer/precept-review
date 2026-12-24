import { Redirect } from "expo-router";
import { useState } from "react";
import { useAccount } from "../../data/account";
import { useFirstRun } from "../../data/first-run";
import { CAN_LOCK } from "../../data/journal";
import { CAN_LOCATE, deviceTimeZone, locateTimeZone } from "../../data/location";
import { Button, Notice, Stack, Text } from "../../ui/controls";
import { TimeZonePicker } from "../../ui/time-zone";
import { useStep, WelcomePage } from "../../ui/welcome-page";

/** Found from where the person is, if they allow it. Otherwise theirs to choose. */
export default function ChooseTimeZone() {
  const { start, timeZone, setTimeZone } = useFirstRun();
  const step = useStep();
  const { local } = useAccount();
  const [looking, setLooking] = useState(false);
  const [missed, setMissed] = useState(false);
  if (!start) return <Redirect href="/welcome" />;

  const locate = async () => {
    setLooking(true);
    const zone = await locateTimeZone();
    setLooking(false);
    setMissed(!zone);
    setTimeZone(zone ?? deviceTimeZone());
  };

  if (CAN_LOCATE && !timeZone)
    return (
      <WelcomePage
        back="/welcome/precepts"
        title="Your time zone"
        about="It decides when your day ends. Your location can find it. It’s used once, on this device, and not kept."
      >
        <Stack gap={12}>
          <Button
            kind="primary"
            label={looking ? "Finding it…" : "Use my location"}
            disabled={looking}
            onPress={() => {
              void locate();
            }}
          />
          <Button
            label="Choose it myself"
            disabled={looking}
            onPress={() => {
              setTimeZone(deviceTimeZone());
            }}
          />
        </Stack>
      </WelcomePage>
    );

  return (
    <WelcomePage back="/welcome/precepts" title="Your time zone">
      {missed ? (
        <Notice>
          <Text>Your location isn’t available. Check the time zone below.</Text>
        </Notice>
      ) : null}
      <TimeZonePicker value={timeZone ?? deviceTimeZone()} onChange={setTimeZone} />
      <Button
        kind="primary"
        label="Continue"
        onPress={() => {
          setTimeZone(timeZone ?? deviceTimeZone());
          step(CAN_LOCK && !local ? "/welcome/lock" : "/welcome/confirm");
        }}
      />
    </WelcomePage>
  );
}
