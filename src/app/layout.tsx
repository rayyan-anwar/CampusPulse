import type { Metadata } from "next";
import "./globals.css";
import ThemeControl from "@/components/theme-control";
export const metadata: Metadata = { title: "CampusPulse | College Attendance", description: "A secure attendance portal for your college." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}<ThemeControl /></body></html>; }