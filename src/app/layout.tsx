import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "CampusPulse | College Attendance", description: "A secure attendance portal for your college." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }