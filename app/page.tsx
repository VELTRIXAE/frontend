import { redirect } from "next/navigation";
import { stellarNetwork } from "@/lib/network-profile";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { FAQ, Features, HowItWorks, NetworkSection, Security } from "@/components/landing/sections";
import { Footer } from "@/components/landing/footer";
import "./landing.css";
export default function Home() {
  if (stellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK) === "mainnet") redirect("/app");
  return <div className="site"><Header/><Hero/><Features/><NetworkSection/><Security/><HowItWorks/><FAQ/><Footer/></div>; }
