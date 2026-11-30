 import { Skeleton } from "@/components/ui/skeleton";
 
 const IndexSkeleton = () => {
   return (
     <div className="min-h-screen bg-background relative overflow-hidden">
       {/* Background decoration */}
       <div className="absolute inset-0 overflow-hidden pointer-events-none">
         <div className="absolute -top-40 -right-40 w-80 h-80 rounded-full bg-primary/5 blur-3xl" />
         <div className="absolute -bottom-40 -left-40 w-80 h-80 rounded-full bg-secondary/10 blur-3xl" />
       </div>
 
       <div className="relative z-10 container mx-auto px-4 py-12">
         {/* Header Skeleton */}
         <header className="text-center mb-8 sm:mb-10 md:mb-12">
           <Skeleton className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 lg:w-36 lg:h-36 rounded-full mx-auto mb-4 sm:mb-5 md:mb-6" />
           <Skeleton className="h-6 sm:h-7 md:h-8 lg:h-9 w-64 sm:w-80 md:w-96 mx-auto mb-2 sm:mb-3" />
           <Skeleton className="h-4 sm:h-5 w-48 sm:w-64 mx-auto mb-1.5 sm:mb-2" />
           <Skeleton className="h-3 sm:h-4 w-32 sm:w-40 mx-auto" />
         </header>
 
         {/* Login Button Skeleton */}
         <div className="text-center mb-6 sm:mb-8 md:mb-10">
           <Skeleton className="h-10 sm:h-12 w-48 sm:w-56 mx-auto rounded-lg" />
         </div>
 
         {/* Role Cards Skeleton */}
         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-6 mb-12 md:mb-16 max-w-6xl mx-auto px-2 sm:px-0">
           {[1, 2, 3, 4].map((i) => (
             <div 
               key={i} 
               className="glass-card p-4 sm:p-6 md:p-8 h-full"
             >
               <div className="flex flex-row sm:flex-col items-start gap-3 sm:gap-0">
                 <Skeleton className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 rounded-xl sm:rounded-2xl sm:mb-4 md:mb-6 flex-shrink-0" />
                 <div className="flex-1 min-w-0 w-full">
                   <Skeleton className="h-5 sm:h-6 md:h-7 w-24 sm:w-28 mb-1 sm:mb-2" />
                   <Skeleton className="h-3 sm:h-4 w-16 sm:w-20 mb-2 sm:mb-3" />
                   <Skeleton className="h-4 sm:h-5 w-full mb-1" />
                   <Skeleton className="h-4 sm:h-5 w-3/4 hidden sm:block" />
                 </div>
               </div>
               <div className="mt-3 sm:mt-4 md:mt-6">
                 <Skeleton className="h-4 sm:h-5 w-28 sm:w-32" />
               </div>
             </div>
           ))}
         </div>
 
         {/* Footer Skeleton */}
         <footer className="text-center mt-12">
           <Skeleton className="h-4 w-64 mx-auto" />
         </footer>
       </div>
     </div>
   );
 };
 
 export default IndexSkeleton;