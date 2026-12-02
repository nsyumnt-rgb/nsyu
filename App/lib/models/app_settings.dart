class AppSettings {
  String company;
  String logo;
  String phone;
  String email;
  String terms;
  double marginPrice;
  String currency;
  String timezone;
  double defaultMargin;
  bool pricesIncludeTax;
  double defaultGstRate;
  String invoicePrefix;
  int nextInvoiceNumber;
  bool allowNegativeStock;
  bool enableCash;
  bool enableUpi;

  /// Shop UPI ID shown on WhatsApp reminders and receipts ('' when not set).
  String upiId;
  bool enableBank;
  bool enableCredit;
  bool allowStaffDiscount;
  double maxStaffDiscountPercent;

  /// Minutes between automatic product refreshes (0 = off). Set by the owner.
  int productRefreshMinutes;

  AppSettings({
    this.company = 'NSYU Traders',
    this.logo = '',
    this.phone = '',
    this.email = '',
    this.terms = '',
    this.marginPrice = 0,
    this.currency = 'INR (₹)',
    this.timezone = 'Asia/Kolkata',
    this.defaultMargin = 20.0,
    this.pricesIncludeTax = false,
    this.defaultGstRate = 0.0,
    this.invoicePrefix = 'INV-',
    this.nextInvoiceNumber = 1,
    this.allowNegativeStock = true,
    this.enableCash = true,
    this.enableUpi = true,
    this.upiId = '',
    this.enableBank = true,
    this.enableCredit = true,
    this.allowStaffDiscount = true,
    this.maxStaffDiscountPercent = 10.0,
    this.productRefreshMinutes = 5,
  });

  factory AppSettings.fromJson(Map<String, dynamic> json) {
    final s = json['settings'] is Map<String, dynamic>
        ? json['settings'] as Map<String, dynamic>
        : json;
    return AppSettings(
      company: json['company']?.toString() ??
          json['name']?.toString() ??
          'NSYU Traders',
      logo: json['logo']?.toString() ?? '',
      phone: json['phone']?.toString() ?? '',
      email: json['email']?.toString() ?? '',
      terms: s['invoiceTerms']?.toString() ??
          json['terms']?.toString() ??
          'Thank you for your business! Goods once sold cannot be returned.',
      marginPrice: double.tryParse(s['defaultMargin']?.toString() ??
              json['marginPrice']?.toString() ??
              '') ??
          20.0,
      currency: s['currency']?.toString() ?? 'INR (₹)',
      timezone: s['timezone']?.toString() ?? 'Asia/Kolkata',
      defaultMargin:
          double.tryParse(s['defaultMargin']?.toString() ?? '') ?? 20.0,
      pricesIncludeTax: s['pricesIncludeTax'] == true,
      defaultGstRate:
          double.tryParse(s['defaultGstRate']?.toString() ?? '') ?? 0.0,
      invoicePrefix: s['invoicePrefix']?.toString() ?? 'INV-',
      nextInvoiceNumber:
          int.tryParse(s['nextInvoiceNumber']?.toString() ?? '') ?? 1,
      allowNegativeStock: s['allowNegativeStock'] != false,
      enableCash: s['enableCash'] != false,
      enableUpi: s['enableUpi'] != false,
      upiId: s['upiId']?.toString().trim() ?? '',
      enableBank: s['enableBank'] != false,
      enableCredit: s['enableCredit'] != false,
      allowStaffDiscount: s['allowStaffDiscount'] != false,
      productRefreshMinutes:
          int.tryParse(s['productRefreshMinutes']?.toString() ?? '') ?? 5,
      maxStaffDiscountPercent:
          double.tryParse(s['maxStaffDiscountPercent']?.toString() ?? '') ??
              10.0,
    );
  }

  Map<String, dynamic> toJson() => {
        'company': company,
        'logo': logo,
        'phone': phone,
        'email': email,
        'terms': terms,
        'marginPrice': marginPrice,
        'currency': currency,
        'timezone': timezone,
        'defaultMargin': defaultMargin,
        'pricesIncludeTax': pricesIncludeTax,
        'defaultGstRate': defaultGstRate,
        'invoicePrefix': invoicePrefix,
        'nextInvoiceNumber': nextInvoiceNumber,
        'allowNegativeStock': allowNegativeStock,
        'enableCash': enableCash,
        'enableUpi': enableUpi,
        'upiId': upiId,
        'enableBank': enableBank,
        'enableCredit': enableCredit,
        'allowStaffDiscount': allowStaffDiscount,
        'maxStaffDiscountPercent': maxStaffDiscountPercent,
        'productRefreshMinutes': productRefreshMinutes,
      };
}
