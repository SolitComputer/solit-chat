import CommunityList from "@/components/CommunityList";

export default function Page() {
    return (
    <>
      {/* HP: daftar komunitas satu layar penuh (seperti sebelumnya) */}
      <div className="md:hidden">
        <CommunityList />
      </div>
      {/* Desktop: daftarnya sudah ada di kolom kiri */}
      <div className="hidden md:flex flex-1 items-center justify-center bg-[color:var(--surface-app)] text-sm text-slate-400">
        Pilih komunitas di sebelah kiri
      </div>
    </>
  );
}