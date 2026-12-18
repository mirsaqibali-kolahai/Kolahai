GRANT SELECT (cutoff_time, new_jar_price_paise) ON public.delivery_settings TO anon;
GRANT EXECUTE ON FUNCTION public.delivery_zone_map() TO anon;
GRANT EXECUTE ON FUNCTION public.delivery_availability_at(double precision, double precision) TO anon;
GRANT EXECUTE ON FUNCTION public.delivery_point_open(double precision, double precision) TO anon;