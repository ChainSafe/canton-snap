// SPDX-License-Identifier: Apache-2.0

import { useState, useEffect, useCallback } from "react";
import { installSnap, getInstalledSnap, invokeSnap } from "../lib/ethereum";
import { NON_CUSTODIAL_ENABLED } from "../lib/features";
import { describeSnapInstallError } from "../lib/snapErrors";

export interface SnapPublicKey {
  compressedPubKey: string;
  fingerprint: string;
  spkiDer: string;
}

export interface SignHashMetadata {
  operation: string;
  tokenSymbol: string;
  amount: string;
  recipient?: string;
  sender?: string;
}

export interface SignHashResult {
  derSignature: string;
  fingerprint: string;
}

export interface SnapState {
  installed: boolean;
  alreadyInstalled: boolean;
  installing: boolean;
  version: string | null;
  error: string | null;
  install: () => Promise<boolean>;
  getPublicKey: (keyIndex?: number) => Promise<SnapPublicKey>;
  signTopology: (hash: string) => Promise<string>;
  signHash: (hash: string, metadata?: SignHashMetadata) => Promise<SignHashResult>;
}

export function useSnap(): SnapState {
  const [installed, setInstalled] = useState(false);
  const [alreadyInstalled, setAlreadyInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Check if snap was installed from a previous session. Skip entirely when
  // the non-custodial flow is disabled: standard MetaMask rejects
  // wallet_getSnaps with RPC 4100, which is harmless (we catch it) but
  // pollutes the console and confuses MetaMask's stream middleware. Custodial
  // builds never need to know about the snap.
  useEffect(() => {
    if (!NON_CUSTODIAL_ENABLED) return;
    getInstalledSnap().then((snap) => {
      if (snap) {
        setInstalled(true);
        setAlreadyInstalled(true);
        setVersion(snap.version);
      }
    });
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    setInstalling(true);
    setError(null);
    try {
      await installSnap();
      setInstalled(true);
      getInstalledSnap().then((snap) => {
        if (snap) setVersion(snap.version);
      });
      return true;
    } catch (e) {
      setError(describeSnapInstallError(e));
      return false;
    } finally {
      setInstalling(false);
    }
  }, []);

  const getPublicKey = useCallback(async (keyIndex = 0): Promise<SnapPublicKey> => {
    return invokeSnap<SnapPublicKey>("canton_getPublicKey", { keyIndex });
  }, []);

  const signTopology = useCallback(async (hash: string): Promise<string> => {
    const result = await invokeSnap<{ derSignature: string }>("canton_signTopology", { hash });
    return result.derSignature;
  }, []);

  const signHash = useCallback(
    async (hash: string, metadata?: SignHashMetadata): Promise<SignHashResult> => {
      return invokeSnap<SignHashResult>("canton_signHash", { hash, metadata });
    },
    [],
  );

  return {
    installed,
    alreadyInstalled,
    installing,
    version,
    error,
    install,
    getPublicKey,
    signTopology,
    signHash,
  };
}
