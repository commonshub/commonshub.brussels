"use client"

import { useEffect } from "react"

import { setUpdateState } from "./updates-cookie"

/** Opening an update marks it read on this device: the dashboard link stops being bold. */
export function MarkRead({ slug }: { slug: string }) {
  useEffect(() => setUpdateState(slug, "read"), [slug])
  return null
}
