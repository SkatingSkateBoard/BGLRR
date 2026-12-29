'use client';
import { useRouter } from 'next/navigation';
import { FormProvider } from '@/components/context/RegistrationContext';
import { MyCarousel } from '@/components/resident-comps/Carousel';
import { signUpResident } from './actions';

export default function RegisterPage() {
    const router = useRouter();

    const handleBack = () => {
        router.push('/pwa/resident/login');
    };

    return (
        // This is the scroll container. The global html/body rule stops the page from scrolling on its own.
        <div className="fixed inset-0 overflow-y-auto overscroll-contain bg-white">
            {/* Decorative header background */}
            <div className="absolute inset-x-0 top-0 h-[45dvh] bg-gradient-to-b from-[rgba(35,35,184,0.90)] to-white">
                <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.15)_2px,transparent_1px)] [background-size:24px_24px]" />
            </div>

            {/* Back button: stays at the top, below the phone's status bar */}
            <button
                type="button"
                onClick={handleBack}
                aria-label="Back to login"
                className="fixed left-0 z-[90] cursor-pointer p-5 bg-white/0"
                style={{ top: 'env(safe-area-inset-top)' }}
            >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.8} stroke="white" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                </svg>
            </button>

            <div className="relative flex min-h-dvh flex-col">
                <p className="px-5 pt-[14dvh] text-left text-[35px] font-bold leading-tight text-white md:text-[30px]">
                    Register your <br /> Resident Account
                </p>

                {/* The sheet grows with the form, so nothing gets cut off */}
                <div className="relative z-[100] mt-6 flex w-full flex-1 justify-center rounded-t-[4vh] bg-white p-5 py-7 md:mx-auto md:w-140">
                    <FormProvider>
                        <MyCarousel signUp={signUpResident} />
                    </FormProvider>
                </div>
            </div>
        </div>
    );
}