import { describe, expect, it } from "vitest";
import type os from "node:os";
import { pickLanIp, proxyArgs } from "./bonjour";

const v4 = (address: string, internal = false) => ({ address, family: "IPv4", internal }) as os.NetworkInterfaceInfo;

describe("nikka.local announcement", () => {
  it("picks the Wi-Fi/Ethernet private IPv4 before VPNs and virtual networks", () => {
    expect(
      pickLanIp({
        lo0: [v4("127.0.0.1", true)],
        utun3: [v4("10.8.0.2")],
        bridge100: [v4("192.168.64.1")],
        en0: [v4("192.168.1.24")],
      }),
    ).toBe("192.168.1.24");
    expect(pickLanIp({ en0: [v4("84.12.3.4")] })).toBeNull();
    expect(pickLanIp({})).toBeNull();
  });

  it("registers the host record nikka.local → IP with dns-sd", () => {
    expect(proxyArgs("192.168.1.24", 3000)).toEqual(["-P", "NIKKA", "_http._tcp", "local", "3000", "nikka.local", "192.168.1.24", "path=/storyboard"]);
  });
});
