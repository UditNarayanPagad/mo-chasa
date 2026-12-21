import { useState, useEffect } from "react";
import { ExternalLink } from "lucide-react";
import { labels } from "./labels";
export function Google({
  query,
  t,
}: {
  query: string;
  t: (k: string) => string;
}) {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => set(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!online || !query.trim()) return null;
  return (
    <a
      className="googleLink"
      href={
        "https://www.google.com/search?q=" + encodeURIComponent(query.trim())
      }
      aria-label={t("google") + " · " + query}
      rel="noopener noreferrer"
      target="_blank"
    >
      <ExternalLink size={16} />
      {t("google")}
    </a>
  );
}
Object.assign(labels, {
  google: "Search Google|ଗୁଗୁଲରେ ଖୋଜନ୍ତୁ|गूगल पर खोजें",
  partSale: "Spare parts|ଯନ୍ତ୍ରାଂଶ|स्पेयर पार्ट्स",
  equipment: "Equipment for sale|ବିକ୍ରି ପାଇଁ ଯନ୍ତ୍ର|बिक्री के उपकरण",
  cropExamples: "Crop examples|ଫସଲ ଉଦାହରଣ|फसलें",
  purpose: "Use|ବ୍ୟବହାର|उपयोग",
  compareHint:
    "Choose up to 3 items from our catalogue to compare price, pack, stock and use.|ଦର, ପ୍ୟାକ୍, ମଜୁତ ଓ ବ୍ୟବହାର ତୁଳନା ପାଇଁ ଆମ ତାଲିକାରୁ ୩ଟି ଯାଏଁ ବାଛନ୍ତୁ।|कीमत, पैक, स्टॉक और उपयोग की तुलना के लिए हमारी सूची से 3 सामान तक चुनें।",
  soilFirst:
    "Match nutrients to your soil test. Check the label and confirm rates with your local KVK.|ମାଟି ପରୀକ୍ଷା ଅନୁସାରେ ସାର ବାଛନ୍ତୁ। ଲେବେଲ ଦେଖି କୃଷି ବିଜ୍ଞାନ କେନ୍ଦ୍ରରେ ମାତ୍ରା ନିଶ୍ଚିତ କରନ୍ତୁ।|मिट्टी की जाँच के अनुसार खाद चुनें। लेबल पढ़ें और कृषि विज्ञान केंद्र से मात्रा पूछें।",
});
