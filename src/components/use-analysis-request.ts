"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useAnalysisRequest() {
  const currentRequest = useRef<AbortController | null>(null);
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const abortRequest = useCallback(() => currentRequest.current?.abort(), []);
  const clearRequest = useCallback(() => { currentRequest.current = null; }, []);
  useEffect(() => abortRequest, [abortRequest]);

  function hasRequest() {
    return currentRequest.current !== null;
  }

  function startRequest() {
    const controller = new AbortController();
    currentRequest.current = controller;
    return controller;
  }

  function isCurrentRequest(controller: AbortController) {
    return currentRequest.current === controller;
  }

  function requestOptions(controller: AbortController) {
    return {
      signal: controller.signal,
      onQueuePosition: (place: number) => {
        if (!controller.signal.aborted && isCurrentRequest(controller)) setQueuePosition(place);
      },
    };
  }

  return { abortRequest, clearRequest, hasRequest, isCurrentRequest, queuePosition, requestOptions, setQueuePosition, startRequest };
}
