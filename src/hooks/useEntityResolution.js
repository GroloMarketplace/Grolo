import { useEffect, useRef, useState } from "react";
import {
  getListingWithSeller,
  getMarketplaceEntities,
  getPublicProfile,
  getSellerProfileById,
  getStoreProfile,
} from "../lib/api/entities";
import { getMarketplaceDiscovery, getMapLocations } from "../lib/api/discovery";

function useResolvedState(load, key, label) {
  const [state, setState] = useState({ data: null, status: key ? "loading" : "idle", error: null });
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    if (!key) {
      setState({ data: null, status: "idle", error: null });
      return () => { cancelled = true; };
    }
    setState({ data: null, status: "loading", error: null });

    Promise.resolve()
      .then(() => loadRef.current())
      .then((nextValue) => {
        if (cancelled) return;
        console.info(`[EntityResolution] ${label} resolved`, { key, found: nextValue != null });
        setState({ data: nextValue, status: "resolved", error: null });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error(`[EntityResolution] ${label} lookup failed`, { key, error });
        setState({ data: null, status: "error", error });
      });

    return () => {
      cancelled = true;
    };
  }, [key, label]);

  return state;
}

function useResolved(load, key) {
  return useResolvedState(load, key, "entity").data;
}

export function useResolvedSeller(sellerId) {
  return useResolved(() => getSellerProfileById(sellerId), sellerId);
}

export function useResolvedSellerState(sellerId) {
  return useResolvedState(() => getSellerProfileById(sellerId), sellerId, "seller");
}

export function useResolvedListingWithSeller(listing) {
  const listingKey = typeof listing === "object" ? listing?.databaseId ?? listing?.id ?? listing?.legacyId : listing;
  return useResolved(() => getListingWithSeller(listing), listingKey);
}

export function useResolvedStoreProfile(sellerId) {
  return useResolved(() => getStoreProfile(sellerId), sellerId);
}

export function useResolvedPublicProfile(userId) {
  return useResolved(() => getPublicProfile(userId), userId);
}

export function useResolvedMarketplaceEntities(options = {}) {
  const key = `${options.includeEvents !== false}:${options.includeMapLocations !== false}`;
  const [entities, setEntities] = useState(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    let cancelled = false;
    setEntities(null);
    getMarketplaceEntities(optionsRef.current)
      .then((nextEntities) => {
        if (!cancelled) setEntities(nextEntities);
      })
      .catch((error) => {
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return entities;
}

export function useMarketplaceDiscovery() {
  const [discovery, setDiscovery] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMarketplaceDiscovery()
      .then((nextDiscovery) => {
        if (!cancelled) setDiscovery(nextDiscovery);
      })
      .catch((error) => {
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return discovery;
}

export function useMapLocations() {
  const [map, setMap] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMapLocations()
      .then((nextMap) => {
        if (!cancelled) setMap(nextMap);
      })
      .catch((error) => {
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return map;
}
